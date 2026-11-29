// @vitest-environment node
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseEngineResultManifest, type EngineResultManifest } from "../manifest";
import { planEngineBubbles, type LoadedArtwork } from "./planEngineBubbles";
import { createImage, drawEllipse } from "./stretch/testImages";

const golden = JSON.parse(readFileSync(path.join(import.meta.dirname, "fixtures", "factory-golden.json"), "utf8")) as {
  baseManifest: Record<string, unknown>;
  cases: { name: string; plan: unknown; bubbles: Record<string, unknown> }[];
};

function manifestOf(name: string, patch: (bubbles: Record<string, unknown>) => Record<string, unknown> = (b) => b): EngineResultManifest {
  const item = golden.cases.find((entry) => entry.name === name)!;
  // 상대 이미지가 여러 번 만들어진 작업: partner-1(옛), partner-2(적용), partner-3(마지막으로 성공). 매니페스트는 적용값만 가리킨다.
  const assets = golden.baseManifest.assets as { path: string; assetId: string }[];
  const partner = assets.find((asset) => asset.path === "processed/partner-1.png")!;
  const moreAssets = [2, 3].map((n) => ({ ...partner, path: `processed/partner-${n}.png`, assetId: `partner-${n}` }));
  const parsed = parseEngineResultManifest({ ...golden.baseManifest, assets: [...assets, ...moreAssets], plan: item.plan, bubbles: patch(structuredClone(item.bubbles)) });
  if (!parsed.ok) throw new Error(parsed.issues.join("\n"));
  return parsed.manifest;
}

function artwork(name: string): LoadedArtwork {
  const mask = createImage(120, 100);
  drawEllipse(mask, 50, 62, 40, 26, [200, 140, 90]);
  drawEllipse(mask, 78, 30, 18, 22, [200, 140, 90]);
  return { file: new File(["png"], name, { type: "image/png" }), size: { width: 120, height: 100, content: { x: 0.1, y: 0.1, width: 0.8, height: 0.8 } }, mask };
}

describe("planEngineBubbles", () => {
  it("forces a demo result (compose.generated=false) to the generated rules and records that in the diagnostics", () => {
    const manifest = manifestOf("demo-edge-lean");
    expect(manifest.bubbles.compose?.generated).toBe(false);
    const result = planEngineBubbles(manifest, { character: artwork("mascot-1.png"), partner: artwork("partner-1.png") });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    // factory는 edge-lean을 샘플 부품 그대로 쓴다. 원본에는 그 부품이 없어 생성 작업 규칙(corner-companion)으로 물러난다.
    expect(result.planned.preset).toBe("corner-companion");
    expect(result.diagnostics.filter((item) => item.code === "generated-forced")).toEqual([
      expect.objectContaining({ code: "generated-forced", field: "generated" }),
    ]);
    for (const side of ["me", "you"] as const) expect(result.planned.configs[side].parts?.some((part) => part.sourceUrl) ?? false).toBe(false);
  });

  it("does not report a forced generated flag for a generated result or when compose.generated is absent", () => {
    for (const manifest of [manifestOf("real-sitting-on-edge"), manifestOf("real-sitting-on-edge", (b) => ({ ...b, compose: { archetype: "corner-companion" } }))]) {
      const result = planEngineBubbles(manifest, { character: artwork("mascot-1.png"), partner: artwork("partner-1.png") });
      expect(result.ok).toBe(true);
      if (result.ok) expect(result.diagnostics.map((item) => item.code)).not.toContain("generated-forced");
    }
  });

  it("reports the compose fields it fell back on", () => {
    const result = planEngineBubbles(manifestOf("real-sitting-on-edge", (b) => ({ ...b, compose: undefined })), { character: artwork("mascot-1.png"), partner: artwork("partner-1.png") });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.diagnostics.filter((item) => item.code === "compose-fallback").map((item) => item.field).sort()).toEqual(["archetype", "generated"]);
  });

  // 두 출처가 다를 수 있는 값(계획 vs 엔진이 읽은 말풍선 값, 적용한 partner-N vs 마지막 partner-N)에서 매니페스트가 이긴다.
  it("takes continuation, partner and the partner image from the manifest, never from another source", () => {
    // 매니페스트: small-prop + other-pose, 상대 이미지는 partner-2(적용값). 같은 에셋 목록에 더 나중의 partner-3이 있어도 읽지 않는다.
    const manifest = manifestOf("real-sitting-on-edge", (b) => ({ ...b, continuation: "small-prop", partner: "other-pose", partnerPath: "processed/partner-2.png" }));
    const character = artwork("mascot-1.png");
    const partner = artwork("partner-2.png");
    const result = planEngineBubbles(manifest, { character, partner });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    // continuation=small-prop → 이어지는 말풍선에 소품(accent)이 실린다. 기본값(body-only)이면 비어 있다.
    expect(result.planned.configs.me.accentFile).toBe(character.file);
    // 상대 쪽은 매니페스트의 partnerPath로 읽은 이미지다.
    expect(result.planned.configs.you.decorationFile).toBe(partner.file);
    expect(result.planned.configs.you.decorationFile?.name).toBe("partner-2.png");

    const bodyOnly = planEngineBubbles(manifestOf("real-sitting-on-edge", (b) => ({ ...b, continuation: "body-only", partner: "body-only" })), { character, partner });
    expect(bodyOnly.ok).toBe(true);
    if (bodyOnly.ok) {
      expect(bodyOnly.planned.configs.me.accentFile).toBeNull();
      // partner=body-only → 상대에는 캐릭터가 없다.
      expect(bodyOnly.planned.configs.you.decorationFile).toBeNull();
    }
  });

  it("ignores a loaded partner when the manifest names none, and fails when the manifest names one that was not loaded", () => {
    const withoutPartnerPath = manifestOf("real-sitting-on-edge", (b) => ({ ...b, partnerPath: undefined }));
    const character = artwork("mascot-1.png");
    const result = planEngineBubbles(withoutPartnerPath, { character, partner: artwork("partner-9.png") });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.planned.configs.you.decorationFile).toBe(character.file);

    const missing = planEngineBubbles(manifestOf("real-sitting-on-edge"), { character });
    expect(missing.ok).toBe(false);
    if (!missing.ok) expect(missing.issues[0]).toContain("partner-1.png");
  });

  it("does not compose an integrated result", () => {
    const manifest = { ...manifestOf("real-sitting-on-edge"), bubbles: { ...manifestOf("real-sitting-on-edge").bubbles, mode: "integrated" as const } };
    const result = planEngineBubbles(manifest, { character: artwork("mascot-1.png") });
    expect(result.ok).toBe(false);
  });
});
