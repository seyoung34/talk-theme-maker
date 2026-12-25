// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createBubbleDecorationLayer, createBubbleFamilyDesignSpec } from "@/lib/theme/bubbleBuilder/geometry";
import { generateBubbleAsset, generateBubbleFamily } from "@/lib/theme/bubbleBuilder/render";
import type { BubbleDecorationLayer, BubbleFamilyDesignSpec } from "@/lib/theme/bubbleBuilder/types";

/*
  렌더는 실제 canvas가 필요해서 happy-dom에서는 그리기 호출 순서만 본다.
  "새 필드를 안 쓰면 이전과 같은 순서로 그린다"는 expectations는 v2-ext를 얹기 전 render.ts에서도 통과해야 한다.
*/

vi.mock("@/lib/theme/bubbleBuilder/alphaBounds", () => ({
  getOpaqueContentBox: () => ({ x: 0, y: 0, width: 1, height: 1 }),
  fullBubbleDecorationContentBox: { x: 0, y: 0, width: 1, height: 1 },
}));

const drawingCalls = new Set(["clearRect", "fill", "stroke", "drawImage"]);
let canvases: Array<{ log: string[] }> = [];

function installFakeCanvas() {
  const logs = new WeakMap<object, { log: string[] }>();
  Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
    configurable: true,
    value(this: HTMLCanvasElement) {
      let entry = logs.get(this);
      if (!entry) {
        entry = { log: [] };
        logs.set(this, entry);
        canvases.push(entry);
      }
      const target = entry;
      return new Proxy({}, {
        get: (_, name: string) => (...args: unknown[]) => {
          void args;
          if (drawingCalls.has(name)) target.log.push(name);
        },
        set: () => true,
      });
    },
  });
  Object.defineProperty(HTMLCanvasElement.prototype, "toBlob", {
    configurable: true,
    value(callback: (blob: Blob | null) => void) {
      callback(new Blob(["png"], { type: "image/png" }));
    },
  });
  vi.stubGlobal("createImageBitmap", async () => ({ width: 50, height: 50, close: vi.fn() }));
}

function specWith(decorations: BubbleDecorationLayer[], variants?: BubbleFamilyDesignSpec["design"]["variants"]): BubbleFamilyDesignSpec {
  const spec = createBubbleFamilyDesignSpec("me");
  return { ...spec, design: { ...spec.design, decorations, ...(variants ? { variants } : {}) } };
}

const file = (name: string) => new File(["x"], name, { type: "image/png" });

beforeEach(() => {
  canvases = [];
  installFakeCanvas();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("generateBubbleFamily without v2-ext fields", () => {
  it("draws the body, then the decoration on the first bubble only", async () => {
    const spec = specWith([createBubbleDecorationLayer("a", "a.png")]);
    await generateBubbleFamily({ spec, platform: "ios", decorationFiles: { a: file("a.png") } });
    expect(canvases[0].log).toEqual(["clearRect", "fill", "stroke", "drawImage"]);
    expect(canvases[1].log).toEqual(["clearRect", "fill", "stroke"]);
  });

  it("draws a decoration over the body even when it covers the text, and warns about it", async () => {
    const spec = specWith([createBubbleDecorationLayer("a", "a.png")]);
    const centered = { ...spec, design: { ...spec.design, decorations: [{ ...createBubbleDecorationLayer("a", "a.png"), offsetY: 0 }] } };
    const family = await generateBubbleFamily({ spec: centered, platform: "ios", decorationFiles: { a: file("a.png") } });
    expect(family.warnings.map((warning) => warning.code)).toContain("decoration-overlap");
  });

  it("returns no decoration warnings and a plain body when there is no decoration file", async () => {
    const family = await generateBubbleFamily({ spec: specWith([]), platform: "ios" });
    expect(canvases.map((canvas) => canvas.log)).toEqual([["clearRect", "fill", "stroke"], ["clearRect", "fill", "stroke"]]);
    expect(family.warnings).toEqual([]);
  });

  it("generateBubbleAsset still draws every side layer on the group variant", async () => {
    const spec = specWith([createBubbleDecorationLayer("a", "a.png")]);
    await generateBubbleAsset({ spec, platform: "ios", variant: "group", decorationFiles: { a: file("a.png") } });
    expect(canvases[0].log).toEqual(["clearRect", "fill", "stroke", "drawImage"]);
  });

  it("builds the Android asset from the same artwork plus the nine-patch frame", async () => {
    const spec = specWith([createBubbleDecorationLayer("a", "a.png")]);
    const family = await generateBubbleFamily({ spec, platform: "android", decorationFiles: { a: file("a.png") } });
    expect(family.assets.map((asset) => asset.file.name)).toEqual([
      "theme_chatroom_bubble_me_01_image.9.png",
      "theme_chatroom_bubble_me_02_image.9.png",
    ]);
  });
});

describe("generateBubbleFamily with v2-ext fields", () => {
  it("draws a behind layer before the body and does not warn about text overlap", async () => {
    const behind = { ...createBubbleDecorationLayer("a", "a.png"), offsetY: 0, placement: "behind" as const };
    const family = await generateBubbleFamily({ spec: specWith([behind]), platform: "ios", decorationFiles: { a: file("a.png") } });
    expect(canvases[0].log).toEqual(["clearRect", "drawImage", "fill", "stroke"]);
    expect(family.warnings.map((warning) => warning.code)).not.toContain("decoration-overlap");
  });

  it("treats placement front like an absent placement", async () => {
    const front = { ...createBubbleDecorationLayer("a", "a.png"), placement: "front" as const };
    await generateBubbleFamily({ spec: specWith([front]), platform: "ios", decorationFiles: { a: file("a.png") } });
    expect(canvases[0].log).toEqual(["clearRect", "fill", "stroke", "drawImage"]);
  });

  it("draws variants.group.decorations on the continuation bubble", async () => {
    const group = createBubbleDecorationLayer("b", "b.png");
    const spec = specWith([createBubbleDecorationLayer("a", "a.png")], { group: { decorations: [group] } });
    await generateBubbleFamily({ spec, platform: "ios", decorationFiles: { a: file("a.png"), b: file("b.png") } });
    expect(canvases[0].log).toEqual(["clearRect", "fill", "stroke", "drawImage"]);
    expect(canvases[1].log).toEqual(["clearRect", "fill", "stroke", "drawImage"]);
  });

  it("keeps the group bubble bare when variants.group.decorations has no matching file", async () => {
    const spec = specWith([createBubbleDecorationLayer("a", "a.png")], { group: { decorations: [createBubbleDecorationLayer("b", "b.png")] } });
    await generateBubbleFamily({ spec, platform: "ios", decorationFiles: { a: file("a.png") } });
    expect(canvases[1].log).toEqual(["clearRect", "fill", "stroke"]);
  });

  it("generateBubbleAsset uses the variant's own layers when overridden, even empty", async () => {
    const spec = specWith([createBubbleDecorationLayer("a", "a.png")], { group: { decorations: [] } });
    await generateBubbleAsset({ spec, platform: "ios", variant: "group", decorationFiles: { a: file("a.png") } });
    expect(canvases[0].log).toEqual(["clearRect", "fill", "stroke"]);
  });
});
