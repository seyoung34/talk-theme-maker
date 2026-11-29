import { describe, expect, it } from "vitest";
import { createArchetypeConfigs, flipForFacing } from "./archetypes";
import { checkLedgeStretch, ledgeOverlap, ledgeSpec, placeOnLedge, visibleSize, type ImageSize } from "./placement";
import { poseAxes, restsOnTopEdge } from "./poses";
import { createPlannedConfigs } from "./planned";
import type { ComposePlan } from "./planned";
import { getBubbleVariantGeometry } from "@/lib/theme/bubbleBuilder";
import { toDesignSpec } from "./config";

const body = { width: 70, height: 70 };
// Evidence job 20261117T115258Z-fzzsq8, processed/mascot-1.png (opaque box measured with alpha > 16).
const seal: ImageSize = { width: 1185, height: 906, content: { x: 16 / 1185, y: 18 / 906, width: 1152 / 1185, height: 872 / 906 } };

describe("pose and placement pairing", () => {
  it("declares axes per main pose and the lying pose rests on the top edge", () => {
    expect(poseAxes("corner-companion")).toEqual({ body: "independent", contact: "touching", position: "top-right" });
    expect(restsOnTopEdge(poseAxes("corner-companion"))).toBe(true);
    expect(restsOnTopEdge(poseAxes("below-speaker"))).toBe(false);
  });
  it("uses ledge for generated jobs and floating for demo", () => {
    const gen = createArchetypeConfigs("corner-companion", { characterSize: seal, generated: true }).me;
    const demo = createArchetypeConfigs("corner-companion", { characterSize: seal }).me;
    expect(gen.stretchBias).toEqual({ x: 0.38, y: 0.62 });
    expect(demo.stretchBias).toBeUndefined();
    // The ledge character is capped by the canvas ceiling, so it is not larger than the floating one.
    expect(gen.decoration.scale).toBeLessThanOrEqual(demo.decoration.scale);
    expect(gen.decoration.offsetY).toBeGreaterThan(demo.decoration.offsetY);
    expect(createArchetypeConfigs("corner-companion", { characterSize: seal, generated: true, placementMode: "floating" }).me.decoration).toEqual(demo.decoration);
  });
});

describe("placeOnLedge on the evidence seal", () => {
  const me = placeOnLedge({ body, borderWidth: 3, radius: 32, character: seal, sign: 1, flipX: true });
  const you = placeOnLedge({ body, borderWidth: 3, radius: 32, character: seal, sign: -1, flipX: false });

  it("sits on the top border with a 6 px overlap", () => {
    expect(ledgeOverlap(3)).toBe(6);
    expect(me.visible.bottom).toBeCloseTo(-35 + 6, 0);
    expect(me.overlap).toBeGreaterThanOrEqual(4);
    expect(me.overlap).toBeLessThanOrEqual(8);
  });
  it("is capped by the canvas ceiling and says so", () => {
    expect(me.canvas.width).toBeLessThanOrEqual(ledgeSpec.maxCanvas + 0.5);
    expect(me.canvas.height).toBeLessThanOrEqual(ledgeSpec.maxCanvas);
    expect(me.faceCapped).toBe(true);
    expect(me.face).toBeGreaterThanOrEqual(44);
    expect(me.visible.height).toBeGreaterThanOrEqual(1.4 * body.height);
  });
  it("overlaps the body only in the outer top corner cell and overhangs outward", () => {
    // Cell: outer 30% of 70 = 21 px.
    expect(me.visible.left).toBeCloseTo(35 - 21 + 1, 0);
    expect(me.visible.right).toBeGreaterThan(35 + 100);
    expect(you.visible.right).toBeCloseTo(-35 + 21 - 1, 0);
    expect(you.visible.left).toBeLessThan(-35 - 100);
    expect(me.check.inCornerCell).toBe(true);
    expect(me.check.overlapWidth).toBeLessThanOrEqual(21);
    expect(me.check.overlapHeight).toBeLessThanOrEqual(21);
  });
  it("leaves free stretch columns and rows on both sides", () => {
    for (const placed of [me, you]) {
      expect(placed.check.ok).toBe(true);
      expect(placed.check.freeColumns!.length).toBeGreaterThanOrEqual(20);
      expect(placed.check.freeRows!.length).toBeGreaterThanOrEqual(20);
    }
    // Me: character at the right, free columns toward the left; you: mirrored.
    expect(me.check.freeColumns!.end).toBeLessThan(35 + me.visible.left);
    expect(you.check.freeColumns!.start).toBeGreaterThan(35 + you.visible.right);
  });
  it("self-check rejects the old placement (character over the whole body width)", () => {
    const old = checkLedgeStretch({ body, borderWidth: 3, radius: 32, visible: { left: -28, right: 172, top: -80, bottom: -29 }, sign: 1 });
    expect(old.ok).toBe(false);
    expect(old.inCornerCell).toBe(false);
    expect(old.freeColumns).toBeNull();
  });
  it("keeps stretch point clearance from the character pixels in the body", () => {
    const configs = createArchetypeConfigs("corner-companion", { characterSize: seal, generated: true, characterFacing: "right" });
    const config = configs.me;
    const geometry = getBubbleVariantGeometry(toDesignSpec("me", config).design, "first");
    const stretchFromTop = geometry.stretch.y - geometry.body.y;
    expect(stretchFromTop - me.overlap).toBeGreaterThanOrEqual(12);
    expect(config.stretchBias!.y).toBeGreaterThanOrEqual(0.6);
  });
  it("matches the sized scale of the visible box", () => {
    expect(visibleSize(me.scale, seal).width).toBeCloseTo(me.visible.width, 1);
  });
});

describe("facing", () => {
  it("flips toward the body", () => {
    expect(flipForFacing("me", "right")).toBe(true);
    expect(flipForFacing("me", "left")).toBe(false);
    expect(flipForFacing("you", "right")).toBe(false);
    expect(flipForFacing("you", "left")).toBe(true);
    expect(flipForFacing("me", "front")).toBeUndefined();
    expect(flipForFacing("you", undefined)).toBeUndefined();
  });
  it("applies in planned configs, and keeps old flips when unknown", () => {
    const file = new File(["a"], "a.png");
    const plan: ComposePlan = { archetype: "corner-companion", palette: [] };
    const known = createPlannedConfigs(plan, file, { characterSize: seal, generated: true, characterFacing: "right" });
    expect(known.configs.me.decoration.flipX).toBe(true);
    expect(known.configs.you.decoration.flipX).toBe(false);
    const own = createPlannedConfigs(plan, file, { characterSize: seal, generated: true, characterFacing: "right", partnerFile: file, partnerSize: seal, partnerFacing: "left" });
    expect(own.configs.you.decoration.flipX).toBe(true);
    const unknown = createPlannedConfigs(plan, file, { characterSize: seal, generated: true });
    expect(unknown.configs.me.decoration.flipX).toBe(false);
    expect(unknown.configs.you.decoration.flipX).toBe(true);
  });
});

describe("planned facing from the mask", () => {
  const plan: ComposePlan = { archetype: "corner-companion", palette: [] };
  const file = new File(["a"], "a.png");
  const lying = (x: number, y: number) => (y > 60 && x > 10 && x < 190) || (y > 10 && x > 120 && x < 190);
  const mask = { width: 200, height: 100, data: new Uint8ClampedArray(200 * 100 * 4) };
  for (let y = 0; y < 100; y++) for (let x = 0; x < 200; x++) if (lying(x, y)) mask.data[(y * 200 + x) * 4 + 3] = 255;
  it("uses the mask when the judge says front or nothing, and records the source", () => {
    const front = createPlannedConfigs(plan, file, { characterSize: seal, generated: true, characterFacing: "front", characterMask: mask });
    expect(front.facing.character).toMatchObject({ facing: "right", source: "mask" });
    expect(front.configs.me.decoration.flipX).toBe(true);
    const judged = createPlannedConfigs(plan, file, { characterSize: seal, generated: true, characterFacing: "left", characterMask: mask });
    expect(judged.facing.character).toMatchObject({ facing: "left", source: "judge" });
    expect(judged.configs.me.decoration.flipX).toBe(false);
  });
});
