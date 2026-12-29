import { fillDefaultSelections } from "@/lib/theme/role/editorState";
import { changedRolesFromSlots, isProtectedColor, mergeRevisionIntoDraft, revisionGlobals, userModifiedRoles, type AiProjectState } from "./aiProject";
import { isBubbleRole, type CanonicalRole } from "@/lib/theme/role/registry";
import { projectDraftToPlatform, type RoleDraft, type UnmappedEntry } from "@/lib/theme/role/projection";
import type { ThemeDraft } from "@/lib/theme/project/draft";
import type { ThemeTemplateId } from "@/lib/theme/templates";
import type { ThemePlatform } from "@/lib/theme/types";
import { applyComposedBubblesToRoleDraft } from "./compose/applyComposedRoleBubbles";
import { listBubbleMaterialPaths, parseEngineResultManifest, type EngineResultManifest } from "./manifest";
import { engineResultToRoleDraft, type EngineRoleDraftReport } from "./toRoleDraft";

export type BubbleComposeFallback = {
  issues: string[];
  canRetry: true;
};

export async function assembleEngineRevisionForEditor(rawManifest: unknown, files: ReadonlyMap<string, Blob>, options: AssembleEngineResultOptions & {
  current: RoleDraft; ai: AiProjectState; changedSlotIds: readonly string[]; overwriteRoles: readonly CanonicalRole[]; applyThemeMode?: boolean;
}) {
  const assembled = await assembleEngineResultForEditor(rawManifest, files, options);
  if (!assembled.ok) return assembled;
  const changedRoles = changedRolesFromSlots(assembled.manifest, options.changedSlotIds);
  if (changedRoles.includes("profile_image_1") && assembled.roleDraft.uploads.theme_icon) changedRoles.push("theme_icon");
  if (changedRoles.some(role => role === "passcode_background" || role === "main_background" || role.startsWith("tab_icon_"))) {
    for (const role of ["splash", "splash_landscape"] as const) {
      if (assembled.roleDraft.uploads[role] && !changedRoles.includes(role)) changedRoles.push(role);
    }
  }
  const modified = userModifiedRoles(options.current, options.ai);
  const keptUserRoles = changedRoles.filter(r => !options.overwriteRoles.includes(r) && (isProtectedColor(options.current, r) || modified.includes(r)));
  const appliedRoles = changedRoles.filter(r => !keptUserRoles.includes(r) && !(assembled.summary.bubbleFallback && isBubbleRole(r)));
  const roleDraft = mergeRevisionIntoDraft(options.current, assembled.roleDraft, appliedRoles, { overwriteRoles: options.overwriteRoles, globals: revisionGlobals(assembled.roleDraft, appliedRoles, { applyThemeMode: options.applyThemeMode ?? true }) });
  return { ...assembled, incomingRoleDraft: assembled.roleDraft, roleDraft, platformView: projectDraftToPlatform(roleDraft, options.activePlatform).draft, changedRoles, keptUserRoles, appliedRoles };
}

export type EngineApplySummary = {
  report: EngineRoleDraftReport;
  unmapped: UnmappedEntry[];
  name: string;
  bubbleFallback: BubbleComposeFallback | null;
};

export type ComposeRoleBubblesFn = (
  draft: RoleDraft,
  manifest: EngineResultManifest,
  files: ReadonlyMap<string, Blob>,
) => Promise<{ ok: true; draft: RoleDraft } | { ok: false; issues: string[] }>;

export type AssembleEngineResultOptions = {
  activePlatform: ThemePlatform;
  templateId: ThemeTemplateId;
  name?: string;
  composeBubbles?: ComposeRoleBubblesFn;
};

export type AssembleEngineResultOutcome =
  | {
      ok: true;
      manifest: EngineResultManifest;
      roleDraft: RoleDraft;
      platformView: ThemeDraft;
      summary: EngineApplySummary;
    }
  | {
      ok: false;
      stage: "manifest" | "import";
      issues: string[];
    };

/**
 * 엔진 결과 매니페스트와 에셋 맵을 검증·변환·말풍선 합성·활성 플랫폼 투영까지 조립한다(S2 순수 계층).
 * 말풍선 합성만 실패하면 나머지(캐릭터·키트·색·잠금)는 유지하고 `summary.bubbleFallback`으로 재시도를 허용한다.
 */
export async function assembleEngineResultForEditor(
  rawManifest: unknown,
  files: ReadonlyMap<string, Blob>,
  options: AssembleEngineResultOptions,
): Promise<AssembleEngineResultOutcome> {
  const parsed = parseEngineResultManifest(rawManifest);
  if (!parsed.ok) {
    return { ok: false, stage: "manifest", issues: parsed.issues };
  }

  const imported = engineResultToRoleDraft(parsed.manifest, files, {
    activePlatform: options.activePlatform,
    name: options.name,
  });
  if (!imported.ok) {
    return { ok: false, stage: "import", issues: imported.issues };
  }

  if (imported.report.colorNotes.length) console.warn("AI 결과의 colorIntent에서 확인할 항목이 있습니다.", imported.report.colorNotes);

  const baseRoleDraft = fillDefaultSelections(imported.draft, options.templateId, options.activePlatform);
  let nextRoleDraft = baseRoleDraft;
  let bubbleFallback: BubbleComposeFallback | null = null;

  if (listBubbleMaterialPaths(parsed.manifest).length > 0) {
    const compose = options.composeBubbles ?? applyComposedBubblesToRoleDraft;
    const composed = await compose(baseRoleDraft, parsed.manifest, files);
    if (composed.ok) {
      nextRoleDraft = composed.draft;
    } else {
      bubbleFallback = { issues: composed.issues, canRetry: true };
    }
  }

  const { composeAndroidArtwork } = await import("./compose/dom/composeAndroidArtwork");
  nextRoleDraft = await composeAndroidArtwork(nextRoleDraft);
  const projected = projectDraftToPlatform(nextRoleDraft, options.activePlatform);
  return {
    ok: true,
    manifest: parsed.manifest,
    roleDraft: nextRoleDraft,
    platformView: projected.draft,
    summary: {
      report: imported.report,
      unmapped: imported.unmapped,
      name: imported.name,
      bubbleFallback,
    },
  };
}
