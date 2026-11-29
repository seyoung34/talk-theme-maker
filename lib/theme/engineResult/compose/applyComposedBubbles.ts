import type { EngineResultManifest } from "../manifest";
import type { EngineTemplateDraft } from "../toUserTemplate";

/** Browser-only preparation step; callers must supply validated manifest and verified files. */
export async function applyComposedBubbles(draft: EngineTemplateDraft, manifest: EngineResultManifest, files: ReadonlyMap<string, Blob>) {
  // Keep canvas and solver code out of the editor's initial bundle.
  const [{ composeEngineBubbles }, { applyDraftPatch, composedBubblesToDraftPatch }] = await Promise.all([
    import("./dom/composeEngineBubbles"),
    import("./draftPatch"),
  ]);
  const result = await composeEngineBubbles(manifest, async (path) => files.get(path), { platforms: [draft.platform] });
  if (!result.ok) return result;
  const set = result.platforms[draft.platform];
  if (!set) return { ok: false as const, issues: ["요청한 플랫폼의 말풍선을 만들지 못했습니다."], diagnostics: result.diagnostics };
  return { ok: true as const, draft: applyDraftPatch(draft, composedBubblesToDraftPatch(set, draft.platform)), diagnostics: result.diagnostics };
}
