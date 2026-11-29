import { describe, expect, it } from "vitest";
import fixture from "@/lib/theme/engineResult/fixtures/fake-provider-result.json";
import { parseEngineResultManifest } from "@/lib/theme/engineResult/manifest";
import { composeInputFromManifest } from "@/lib/theme/engineResult/compose/composeInput";

// 결정 0021의 읽기 규칙: `bubbles.compose`는 필드별로 관대하게 읽는다. 기존 픽스처(0020 시점, compose 없음)를 바탕으로 한다.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Loose = Record<string, any>;
const sample = () => structuredClone(fixture) as unknown as Loose;

function read(compose: unknown, mutate?: (value: Loose) => void) {
  const value = sample();
  if (compose !== undefined) value.bubbles.compose = compose;
  mutate?.(value);
  const result = parseEngineResultManifest(value);
  if (!result.ok) throw new Error(result.issues.join("\n"));
  return result.manifest;
}

describe("bubbles.compose reading (decision 0021)", () => {
  it("keeps a manifest without compose as it was (0020 fixture)", () => {
    expect(read(undefined).bubbles).not.toHaveProperty("compose");
  });

  it("reads every field of a valid compose", () => {
    const compose = { archetype: "below-speaker", generated: true, bodyShape: "square", poseKind: "sitting", poseContact: "on-edge", characterFacing: "left", partnerFacing: "right" };
    expect(read(compose).bubbles.compose).toEqual(compose);
  });

  it("drops only the field with an unknown value and keeps the others", () => {
    const manifest = read({ archetype: "teleporter", generated: "yes", bodyShape: "round", poseKind: "flying", poseContact: "beside", characterFacing: "up", partnerFacing: "right" });
    // poseKind가 틀리면 그것에 기대는 poseContact도 읽지 않는다. 그 밖의 필드는 서로 영향이 없다.
    expect(manifest.bubbles.compose).toEqual({ partnerFacing: "right" });
  });

  it("reads a field the next engine adds as unknown: dropped, never an error", () => {
    const manifest = read({ archetype: "edge-lean", futureField: { deep: [1, 2, 3] }, poseKind: "juggling" });
    expect(manifest.bubbles.compose).toEqual({ archetype: "edge-lean" });
  });

  it("never rejects the manifest for a compose that is not an object or has nothing readable", () => {
    for (const bad of [null, "x", 3, [], {}, { archetype: 1 }]) expect(read(bad).bubbles).not.toHaveProperty("compose");
  });

  it("applies the engine's preconditions by dropping the field", () => {
    const withoutPartner = read({ partnerFacing: "left", characterFacing: "right" }, (value) => { delete value.bubbles.partnerPath; });
    expect(withoutPartner.bubbles.compose).toEqual({ characterFacing: "right" });
    expect(read({ poseContact: "beside" }).bubbles).not.toHaveProperty("compose");
  });

  it("does not read compose in integrated mode", () => {
    const value = sample();
    value.bubbles.mode = "integrated";
    value.assets.push({ path: "processed/integrated-1.png", kind: "integrated", mediaType: "image/png", bytes: 3, sha256: "a".repeat(64), width: 2, height: 2 });
    const bubbles = ["bubble_me_1", "bubble_me_2", "bubble_you_1", "bubble_you_2"].map((role) => {
      value.assets.push({ path: `r/${role}.png`, kind: "integrated", mediaType: "image/png", bytes: 3, sha256: "b".repeat(64), width: 2, height: 2 });
      value.assets.push({ path: `r/${role}.json`, kind: "integrated", mediaType: "application/json", bytes: 3, sha256: "c".repeat(64) });
      return { role, path: `r/${role}.png`, geometryPath: `r/${role}.json` };
    });
    value.bubbles.integrated = { assetPath: "processed/integrated-1.png", bubbles };
    value.bubbles.compose = { archetype: "edge-lean" };
    const result = parseEngineResultManifest(value);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.manifest.bubbles).not.toHaveProperty("compose");
    expect(composeInputFromManifest(result.manifest)).toBeUndefined();
  });
});

describe("composeInputFromManifest", () => {
  it("falls back to documented defaults when compose is absent (pre-0021 manifest)", () => {
    const input = composeInputFromManifest(read(undefined))!;
    expect(input.fallbacks).toEqual(["archetype", "generated"]);
    expect(input.plan.archetype).toBe("corner-companion");
    expect(input.artwork).toEqual({ generated: true });
    expect(input.plan).not.toHaveProperty("poseKind");
    expect(input.hasPartnerImage).toBe(true);
  });

  it("uses the compose values and the manifest's continuation, partner, palette and border", () => {
    const manifest = read({ archetype: "below-speaker", generated: false, bodyShape: "square", poseKind: "standing", poseContact: "beside", characterFacing: "left" }, (value) => { value.plan.palette = ["#ffe6ed", "#ffffff"]; value.plan.bubbleBorder = "none"; value.bubbles.continuation = "small-prop"; });
    const input = composeInputFromManifest(manifest)!;
    expect(input.fallbacks).toEqual([]);
    expect(input.plan).toEqual({ archetype: "below-speaker", continuation: "small-prop", partner: manifest.bubbles.partner, palette: ["#ffe6ed", "#ffffff"], bubbleBorder: "none", poseKind: "standing", poseContact: "beside" });
    expect(input.artwork).toEqual({ generated: false, bodyShape: "square", characterFacing: "left" });
  });

  it("maps the three axes to the closest archetype only when compose.archetype is missing", () => {
    const axes = { body: "independent", contact: "overlap-front", position: "top-right" };
    expect(composeInputFromManifest(read({ generated: true }, (value) => { value.bubbles.axes = axes; }))!.plan.archetype).toBe("edge-lean");
    expect(composeInputFromManifest(read({ archetype: "corner-companion", generated: true }, (value) => { value.bubbles.axes = axes; }))!.plan.archetype).toBe("corner-companion");
  });
});
