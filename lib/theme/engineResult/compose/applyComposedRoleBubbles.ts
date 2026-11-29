import type { RoleDraft } from "@/lib/theme/role/projection";
import type { ThemePlatform } from "@/lib/theme/types";
import type { EngineResultManifest } from "../manifest";

/**
 * Browser-only preparation step(`applyComposedBubbles`의 role 정본 판). 두 플랫폼 말풍선을 모두 합성해 `RoleDraft`에 반영한다.
 * 호출하는 곳은 아직 없다. 한 플랫폼이라도 합성하지 못하면 부분 결과를 내지 않고 실패를 돌려준다.
 */
export async function applyComposedBubblesToRoleDraft(draft: RoleDraft, manifest: EngineResultManifest, files: ReadonlyMap<string, Blob>, activePlatform: ThemePlatform) {
  // Keep canvas and solver code out of the editor's initial bundle.
  const [{ composeEngineBubbles }, { composedSetsToRoleDraft }] = await Promise.all([
    import("./dom/composeEngineBubbles"),
    import("./roleDraftPatch"),
  ]);
  const result = await composeEngineBubbles(manifest, async (path) => files.get(path), { platforms: ["ios", "android"] });
  if (!result.ok) return result;
  const { ios, android } = result.platforms;
  if (!ios || !android) return { ok: false as const, issues: ["두 플랫폼의 말풍선을 모두 만들지 못했습니다."], diagnostics: result.diagnostics };
  return { ok: true as const, draft: composedSetsToRoleDraft(draft, { ios, android }, activePlatform), diagnostics: result.diagnostics };
}
