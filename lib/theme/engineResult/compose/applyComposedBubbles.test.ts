import { describe, expect, it, vi } from "vitest";
import type { EngineResultManifest } from "../manifest";
import type { EngineTemplateDraft } from "../toUserTemplate";
import { applyComposedBubbles } from "./applyComposedBubbles";

const compose = vi.hoisted(() => vi.fn());
vi.mock("./dom/composeEngineBubbles", () => ({ composeEngineBubbles: compose }));
const patch = vi.hoisted(() => ({ make: vi.fn(), apply: vi.fn() }));
vi.mock("./draftPatch", () => ({ composedBubblesToDraftPatch: patch.make, applyDraftPatch: patch.apply }));

describe("applyComposedBubbles", () => {
  it("returns a failed composition without changing the draft and requests only its platform", async () => {
    const draft = { platform: "ios" } as EngineTemplateDraft;
    const manifest = {} as EngineResultManifest;
    const files = new Map([["art.png", new Blob(["image"])]]);
    compose.mockResolvedValueOnce({ ok: false, issues: ["bad"], diagnostics: [] });
    const result = await applyComposedBubbles(draft, manifest, files);
    expect(result).toEqual({ ok: false, issues: ["bad"], diagnostics: [] });
    expect(compose.mock.calls[0][2]).toEqual({ platforms: ["ios"] });
    expect(await compose.mock.calls[0][1]("art.png")).toBe(files.get("art.png"));
    expect(draft).toEqual({ platform: "ios" });
  });
  it("applies only the requested platform after successful composition", async () => {
    const draft = { platform: "android" } as EngineTemplateDraft;
    const set = { name: "android-set" };
    const output = { platform: "android", name: "result" };
    compose.mockResolvedValueOnce({ ok: true, platforms: { android: set }, diagnostics: [] });
    patch.make.mockReturnValueOnce({ upload: 1 });
    patch.apply.mockReturnValueOnce(output);
    const result = await applyComposedBubbles(draft, {} as EngineResultManifest, new Map());
    expect(patch.make).toHaveBeenCalledWith(set, "android");
    expect(patch.apply).toHaveBeenCalledWith(draft, { upload: 1 });
    expect(result).toEqual({ ok: true, draft: output, diagnostics: [] });
  });
});
