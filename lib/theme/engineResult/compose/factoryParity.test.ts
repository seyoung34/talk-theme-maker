// @vitest-environment node
import { readFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { parseEngineResultManifest } from "../manifest";
import { toDesignSpec, type BuilderSideConfig } from "./config";
import { composeInputFromManifest } from "./composeInput";
import { fitVariantCanvases } from "./fitCanvas";
import { createPlannedConfigs } from "./planned";
import { solveStretch, type RgbaImage } from "./stretch";
import { STD, drawDecoration, drawEllipse, standardBubble } from "./stretch/testImages";

/**
 * 같은 입력에서 factory-v2와 같은 결과가 나오는지 본다.
 *
 * `fixtures/factory-golden.json`은 factory-v2(`integration/original-merge` 0868370)에서 가짜 제공자로 끝낸 작업 10개의 실제 매니페스트와,
 * factory 화면(`app/lib/loadJobConfigs.ts`)이 같은 작업에서 읽는 입력으로 factory 합성 순수 함수를 돌린 결과다.
 * 여기서는 매니페스트만으로 입력을 만들어(`composeInputFromManifest`) 원본에 이식한 함수를 돌리고 값 하나하나를 대조한다.
 * 만드는 법과 한계는 `fixtures/README.md`에 있다.
 */

const fixtures = path.join(import.meta.dirname, "fixtures");
type Golden = {
  baseManifest: Record<string, unknown>;
  cases: {
    name: string;
    plan: unknown;
    bubbles: Record<string, unknown>;
    input: { characterSize: unknown; partnerSize?: unknown; generated: boolean; bodyShape?: "square"; characterFacing?: string; partnerFacing?: string; image: string };
    expected: {
      preset: string; notice?: string; poseKind?: string; placementMode?: string;
      facing: { character: unknown; partner: unknown };
      sides: Record<"me" | "you", { config: unknown; spec: unknown; fit: Record<"first" | "group", { before: unknown; after: unknown; clampedBy?: unknown; spec: unknown }> }>;
    };
  }[];
};
const golden = JSON.parse(readFileSync(path.join(fixtures, "factory-golden.json"), "utf8")) as Golden;

const plain = (config: BuilderSideConfig) => JSON.parse(JSON.stringify(config, (_key, value) => (value instanceof File ? { __file: value.name } : value)));
/** JSON 왕복. factory 쪽 값도 같은 길을 거쳤으니 `undefined` 필드는 양쪽에서 사라진다. 시각(`createdAt`·`updatedAt`)은 실행마다 달라 0으로 맞춘다. */
const roundTrip = <T>(value: T): T => JSON.parse(JSON.stringify(value, (key, item) => (key === "createdAt" || key === "updatedAt" ? 0 : item))) as T;

async function decode(file: string): Promise<{ bytes: Buffer; mask: RgbaImage }> {
  const bytes = readFileSync(path.join(fixtures, file));
  const { data, info } = await sharp(bytes).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { bytes, mask: { width: info.width, height: info.height, data: new Uint8ClampedArray(data) } };
}

describe("factory parity: bubble composition pure logic", () => {
  it("has the cases it claims to cover", () => {
    expect(golden.cases.map((item) => item.name)).toEqual([
      "demo-default", "real-sitting-on-edge", "real-lying-facing", "real-small-prop-bodyonly-noborder", "pixel-art-tonal",
      "real-below-speaker", "real-body-bubble-fallback", "demo-edge-lean", "real-hanging", "real-peeking-front",
      "synthetic-wide-lying", "synthetic-tall-standing", "synthetic-head-left-floating", "synthetic-wide-demo-default",
    ]);
  });

  describe.each(golden.cases)("$name", (item) => {
    const manifestInput = { ...golden.baseManifest, plan: item.plan, bubbles: item.bubbles };

    it("reads the manifest through the adapter and derives the factory screen's inputs from it", () => {
      const parsed = parseEngineResultManifest(manifestInput);
      expect(parsed.ok, parsed.ok ? "" : parsed.issues.join("\n")).toBe(true);
      if (!parsed.ok) return;
      const input = composeInputFromManifest(parsed.manifest)!;
      expect(input.fallbacks).toEqual([]);
      expect(input.artwork.generated).toBe(item.input.generated);
      expect(input.artwork.bodyShape).toBe(item.input.bodyShape);
      expect(input.artwork.characterFacing).toBe(item.input.characterFacing);
      expect(input.artwork.partnerFacing).toBe(item.input.partnerFacing);
      expect(input.hasPartnerImage).toBe(item.input.partnerSize !== undefined);
    });

    it("composes the same starting configs, design specs and canvas fit as factory-v2", async () => {
      const parsed = parseEngineResultManifest(manifestInput);
      if (!parsed.ok) throw new Error(parsed.issues.join("\n"));
      const input = composeInputFromManifest(parsed.manifest)!;
      const { bytes, mask } = await decode(item.input.image);
      const characterFile = new File([new Uint8Array(bytes)], path.basename(parsed.manifest.bubbles.characterPath!), { type: "image/png" });
      const partnerFile = input.hasPartnerImage ? new File([new Uint8Array(bytes)], path.basename(parsed.manifest.bubbles.partnerPath!), { type: "image/png" }) : undefined;
      const characterSize = item.input.characterSize as { width: number; height: number };
      const planned = createPlannedConfigs(input.plan, characterFile, {
        ...input.artwork,
        characterSize: item.input.characterSize as never,
        characterMask: mask,
        ...(partnerFile ? { partnerFile, partnerSize: item.input.partnerSize as never, partnerMask: mask } : {}),
      });
      expect(characterSize.width).toBe(mask.width);

      const expected = item.expected;
      expect(planned.preset).toBe(expected.preset);
      expect(planned.notice).toBe(expected.notice);
      expect(planned.poseKind).toBe(expected.poseKind);
      expect(planned.placementMode).toBe(expected.placementMode);
      expect(roundTrip({ character: { facing: planned.facing.character.facing, source: planned.facing.character.source }, partner: { facing: planned.facing.partner.facing, source: planned.facing.partner.source } })).toEqual(expected.facing);

      for (const side of ["me", "you"] as const) {
        const config = planned.configs[side];
        expect(roundTrip(plain(config)), `${side} config`).toEqual(roundTrip(expected.sides[side].config));
        const spec = toDesignSpec(side, config);
        expect(roundTrip(spec), `${side} spec`).toEqual(roundTrip(expected.sides[side].spec));

        const layersFor = (variant: "first" | "group") => spec.design.variants?.[variant]?.decorations ?? (variant === "first" ? spec.design.decorations ?? [] : []);
        const size = (file: File | null) => (!file ? undefined : file.name === characterFile.name ? item.input.characterSize : item.input.partnerSize ?? item.input.characterSize);
        const sources = { [`builder-deco-${side}`]: size(config.decorationFile), [`builder-accent-${side}`]: size(config.accentFile) };
        const fit = fitVariantCanvases({ spec, layers: { first: layersFor("first"), group: layersFor("group") }, sources: sources as never });
        for (const variant of ["first", "group"] as const) {
          const got = roundTrip({ before: fit[variant].before, after: fit[variant].after, clampedBy: (fit[variant] as { clampedBy?: unknown }).clampedBy, spec: fit[variant].spec });
          expect(got, `${side} ${variant} fit`).toEqual(roundTrip(expected.sides[side].fit[variant]));
        }
      }
    });
  });

  it("solves the same stretch point on the shared synthetic images as factory-v2", () => {
    const expected = JSON.parse(readFileSync(path.join(fixtures, "stretch-golden.json"), "utf8"));
    const head = drawDecoration(standardBubble(), (img, color) => drawEllipse(img, 50, 40, 45, 30, color));
    expect(roundTrip(solveStretch({ image: standardBubble(), body: STD.body, decorationMasks: [] }))).toEqual(expected.standard);
    expect(roundTrip(solveStretch({ image: standardBubble(), body: STD.body, decorationMasks: [head] }))).toEqual(expected.headTopLeft);
  });
});
