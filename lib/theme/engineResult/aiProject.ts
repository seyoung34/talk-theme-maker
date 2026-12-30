import { getBubbleDecorationLayers } from "@/lib/theme/bubbleBuilder";
import { autoMainPaletteCandidateId, autoToneCandidateId } from "@/lib/theme/autoColor";
import { getDerivedColorRule } from "@/lib/theme/project/colorInheritance";
import type { RoleDraft } from "@/lib/theme/role/projection";
import { isCanonicalRole, roleToSlot, rolesVisibleOn, type CanonicalRole } from "@/lib/theme/role/registry";
import { resolveRoleAlias } from "@/lib/theme/role/aliases";
import type { EngineResultManifest } from "./manifest";

export function revisionReasonKo(reason: string): string {
  const messages: Record<string, string> = { ambiguous: "바꿀 대상을 골라 주세요.", multiple: "바꿀 항목을 확인해 주세요.", conflict: "선택한 항목과 요청이 달라요. 바꿀 대상을 골라 주세요.", "partly-unsupported": "일부 항목은 직접 편집해야 해요. 바꿀 수 있는 항목을 확인해 주세요." };
  return messages[reason] ?? (/[가-힣]/.test(reason) ? reason : "바꿀 항목을 확인해 주세요.");
}
export type AiThreadEntry = { id: string; at: string; kind: "user" | "plan" | "intent" | "result" | "note"; text: string; intent?: { status: string; targets: string[]; preserved: string[]; reason?: string; resolution: "pending" | "confirmed" | "edited" | "cancelled" | "expired" } };
export function readAiThread(raw: unknown): AiThreadEntry[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  return raw.filter((_, index, all) => index === 0 || index >= all.length - 59).flatMap((v): AiThreadEntry[] => {
    if (!v || typeof v !== "object" || typeof v.id !== "string" || typeof v.at !== "string" || !Number.isFinite(Date.parse(v.at)) || !["user", "plan", "intent", "result", "note"].includes(v.kind) || typeof v.text !== "string") return [];
    const id = v.id.slice(0, 100);
    if (seen.has(id)) return [];
    seen.add(id);
    const intent = v.intent && typeof v.intent === "object" && ["ready", "confirm", "unsupported", "nothing", "busy"].includes(v.intent.status) && Array.isArray(v.intent.targets) && Array.isArray(v.intent.preserved) && ["pending", "confirmed", "edited", "cancelled", "expired"].includes(v.intent.resolution) ? { status: v.intent.status, targets: v.intent.targets.filter((x: unknown) => typeof x === "string").slice(0, 6).map((x: string) => x.slice(0, 100)), preserved: v.intent.preserved.filter((x: unknown) => typeof x === "string").slice(0, 6).map((x: string) => x.slice(0, 100)), ...(typeof v.intent.reason === "string" ? { reason: revisionReasonKo(v.intent.reason.slice(0, 400)) } : {}), resolution: v.intent.resolution } : undefined;
    return [{ id, at: v.at, kind: v.kind, text: v.kind === "intent" && (v.intent?.status === "confirm" || /^(ambiguous|multiple|conflict|partly-unsupported)$/.test(v.text)) ? revisionReasonKo(v.text.slice(0, 1000)) : v.text.slice(0, 1000), ...(intent ? { intent } : {}) }];
  });
}
export type AiRevisionVersionEntry = { revisionId: string; manifestRevision: number; baseManifestRevision: number; instruction: string; targets: string[]; outcome: "succeeded" | "partial" | "failed"; chargedCredits: number; isFree: boolean; decision: "applied" | "dismissed" | "pending"; createdAt: string };
export function readAiVersions(raw: unknown): AiRevisionVersionEntry[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  return raw.flatMap((v): AiRevisionVersionEntry[] => {
    if (!v || typeof v.revisionId !== "string" || !v.revisionId || v.revisionId.length > 100 || seen.has(v.revisionId) || !Number.isSafeInteger(v.manifestRevision) || v.manifestRevision < 1 || !Number.isSafeInteger(v.baseManifestRevision) || v.baseManifestRevision < 1 || typeof v.instruction !== "string" || !Array.isArray(v.targets) || !v.targets.every((t: unknown) => typeof t === "string") || !["succeeded", "partial", "failed"].includes(v.outcome) || !Number.isSafeInteger(v.chargedCredits) || v.chargedCredits < 0 || typeof v.isFree !== "boolean" || !["applied", "dismissed", "pending"].includes(v.decision) || typeof v.createdAt !== "string" || !Number.isFinite(Date.parse(v.createdAt))) return [];
    seen.add(v.revisionId);
    return [{ revisionId: v.revisionId, manifestRevision: v.manifestRevision, baseManifestRevision: v.baseManifestRevision, instruction: v.instruction.slice(0, 500), targets: v.targets.slice(0, 6).map((t: string) => t.slice(0, 100)), outcome: v.outcome, chargedCredits: v.chargedCredits, isFree: v.isFree, decision: v.decision, createdAt: v.createdAt }];
  }).slice(-20);
}
export type AiProjectState = { versions?: AiRevisionVersionEntry[]; thread?: AiThreadEntry[]; schema: 1; jobId: string; appliedRevision: number; baseline: Record<string, string>; appliedAt: string; pendingRevisionId?: string; stagedRevisionId?: string; stagedSince?: number; revisionCharges?: Record<string, number>; revisionDisabled?: boolean; dismissedRevision?: { id: string; revision: number; since: number; slotIds: string[] }; prompt?: string; quality?: number; applied?: { background: string } };
/** Exclude earlier rejected changes while allowing a new revision of the same slot. */
export function revisionComparisonSince(ai: AiProjectState): number {
  return Math.max(ai.appliedRevision, ai.dismissedRevision?.revision ?? 0);
}
export function readAiProject(raw: unknown): AiProjectState | undefined {
  if (!raw || typeof raw !== "object") return;
  const v = raw as AiProjectState;
  if (v.schema !== 1 || typeof v.jobId !== "string" || !v.jobId || !Number.isSafeInteger(v.appliedRevision) || v.appliedRevision < 1 || typeof v.appliedAt !== "string" || !Number.isFinite(Date.parse(v.appliedAt)) || !v.baseline || typeof v.baseline !== "object" || Array.isArray(v.baseline) || Object.values(v.baseline).some(x => typeof x !== "string") || (v.pendingRevisionId !== undefined && typeof v.pendingRevisionId !== "string")) return;
  const thread = readAiThread(v.thread);
  return { ...(v.versions !== undefined ? { versions: readAiVersions(v.versions) } : {}), ...(Number.isSafeInteger(v.stagedSince) && v.stagedSince! >= 1 ? { stagedSince: v.stagedSince } : {}), ...(v.revisionCharges && typeof v.revisionCharges === "object" && !Array.isArray(v.revisionCharges) && Object.values(v.revisionCharges).every(x => typeof x === "number" && Number.isFinite(x) && x >= 0) ? { revisionCharges: { ...v.revisionCharges } } : {}), ...(typeof v.stagedRevisionId === "string" ? { stagedRevisionId: v.stagedRevisionId } : {}), ...(v.revisionDisabled === true ? { revisionDisabled: true } : {}), ...(v.dismissedRevision && typeof v.dismissedRevision.id === "string" && Number.isSafeInteger(v.dismissedRevision.revision) && Number.isSafeInteger(v.dismissedRevision.since) && v.dismissedRevision.since >= 1 && v.dismissedRevision.revision >= v.dismissedRevision.since && Array.isArray(v.dismissedRevision.slotIds) && v.dismissedRevision.slotIds.every(x => typeof x === "string") ? { dismissedRevision: v.dismissedRevision } : {}), ...(thread.length ? { thread } : {}), ...(typeof v.prompt === "string" ? { prompt: v.prompt } : {}), ...(Number.isInteger(v.quality) && v.quality! >= 1 && v.quality! <= 4 ? { quality: v.quality } : {}), schema: 1, jobId: v.jobId, appliedRevision: v.appliedRevision, baseline: { ...v.baseline }, appliedAt: v.appliedAt, ...(v.pendingRevisionId ? { pendingRevisionId: v.pendingRevisionId } : {}), ...(typeof v.applied?.background === "string" && v.applied.background.length <= 200 ? { applied: { background: v.applied.background } } : {}) };
}
function stable(value: unknown): unknown {
  if (value instanceof Blob) return { size: value.size };
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([k,v]) => [k, stable(v)]));
  return value;
}
function maps(draft: RoleDraft): Record<string, Record<string, unknown> | undefined> {
  const { schema: _schema, setBy: _setBy, themeMode: _themeMode, colorSeeds: _colorSeeds, bubble, ...rest } = draft;
  void _schema; void _setBy; void _themeMode; void _colorSeeds;
  return { ...rest, ...Object.fromEntries(Object.entries(bubble).map(([k,v]) => [`bubble.${k}`, v])) };
}
export function roleFingerprint(draft: RoleDraft, role: CanonicalRole): string {
  const values = Object.fromEntries(Object.entries(maps(draft)).map(([k,v]) => [k, k === "uploads" ? (v?.[role] as RoleDraft["uploads"][CanonicalRole])?.map(x => ({ id: x.id, size: x.file?.size ?? x.catalog?.size, width: x.catalog?.width, height: x.catalog?.height })) : k === "remoteUploadRefs" ? (v?.[role] as {id:string}[] | undefined)?.map(x => x.id) : v?.[role]]));
  const json = JSON.stringify(stable(values));
  let hash = 2166136261;
  for (let i=0;i<json.length;i++) hash = Math.imul(hash ^ json.charCodeAt(i), 16777619);
  return (hash >>> 0).toString(16);
}
export function captureBaseline(draft: RoleDraft): Record<string,string> {
  const roles = new Set([...rolesVisibleOn("android"), ...rolesVisibleOn("ios")]);
  return Object.fromEntries([...roles].filter(isCanonicalRole).map(r => [r, roleFingerprint(draft,r)]));
}
/**
 * 앱이 계산해 따라가는 색인가. 이런 색은 배경 분석·레시피 개선·저장본 정리로 값이 달라져도 사용자가 고친 것이 아니다.
 * 사용자의 모든 색 조작은 `setBy`에 "operator"로 남으므로(`draftCommands`) 호출하는 쪽에서 그것부터 본다.
 */
function followsAppColor(draft: RoleDraft, role: CanonicalRole): boolean {
  if (draft.selections[role] === autoMainPaletteCandidateId || draft.selections[role] === autoToneCandidateId) return true;
  return draft.colors[role] === undefined && Boolean(getDerivedColorRule(role));
}
export function userModifiedRoles(draft: RoleDraft, ai: AiProjectState): CanonicalRole[] {
  return [...new Set([...Object.keys(captureBaseline(draft)), ...Object.keys(ai.baseline)])].filter(isCanonicalRole).filter(r => draft.setBy?.[r] === "operator" || (!followsAppColor(draft,r) && roleFingerprint(draft,r) !== ai.baseline[r]));
}
export function changedRolesFromSlots(manifest: EngineResultManifest, ids: readonly string[]): CanonicalRole[] {
  return [...new Set([...manifest.slots.android,...manifest.slots.ios].filter(s => ids.includes(s.slotId)).map(s => s.role).filter(isCanonicalRole).map(r => resolveRoleAlias(r).canonical))];
}
type GlobalChange<T> = { kind: "keep" } | { kind: "set"; value: T } | { kind: "clear" };
export type RevisionGlobals = { themeMode: GlobalChange<NonNullable<RoleDraft["themeMode"]>>; colorSeeds: GlobalChange<NonNullable<RoleDraft["colorSeeds"]>> };
export function revisionGlobals(next: RoleDraft, roles: readonly CanonicalRole[], options?: { applyThemeMode?: boolean }): RevisionGlobals {
  return { themeMode: options?.applyThemeMode && roles.length && next.themeMode ? { kind: "set", value: next.themeMode } : { kind: "keep" }, colorSeeds: roles.includes("main_background") ? (next.colorSeeds ? { kind: "set", value: next.colorSeeds } : { kind: "clear" }) : { kind: "keep" } };
}
export function isProtectedColor(draft: RoleDraft, role: CanonicalRole): boolean {
  const isColor = (["android", "ios"] as const).some(platform => roleToSlot(role, platform)?.kind === "color");
  return isColor && (draft.setBy?.[role] === "operator" || (draft.colors[role] !== undefined && draft.selections[role] !== autoToneCandidateId && draft.selections[role] !== autoMainPaletteCandidateId && draft.setBy?.[role] !== "auto"));
}
export function mergeRevisionIntoDraft(current: RoleDraft, next: RoleDraft, requestedRoles: readonly CanonicalRole[], options?: { globals?: RevisionGlobals; protectColors?: boolean; overwriteRoles?: readonly CanonicalRole[] }): RoleDraft {
  const roles = options?.protectColors === false ? requestedRoles : requestedRoles.filter(role => !isProtectedColor(current, role) || options?.overwriteRoles?.includes(role));
  const merge = (a: Record<string, unknown> = {}, b: Record<string,unknown> = {}) => {
    const out = { ...a }; for (const r of roles) { if (Object.hasOwn(b,r)) out[r] = b[r]; else delete out[r]; } return out;
  };
  const out = { ...current, bubble: { ...current.bubble, decorationSources: { ...current.bubble.decorationSources } } };
  for (const key of new Set([...Object.keys(current),...Object.keys(next)])) {
    if (key === "schema" || key === "bubble" || key === "setBy" || key === "themeMode" || key === "colorSeeds") continue;
    Object.assign(out, { [key]: merge(maps(current)[key], maps(next)[key]) });
  }
  const globals = options?.globals;
  if (globals?.themeMode.kind === "set") out.themeMode = globals.themeMode.value;
  if (globals?.themeMode.kind === "clear") out.themeMode = undefined;
  if (globals?.colorSeeds.kind === "set") out.colorSeeds = globals.colorSeeds.value;
  if (globals?.colorSeeds.kind === "clear") out.colorSeeds = undefined;
  out.setBy = { ...current.setBy };
  for (const role of roles) out.setBy[role] = "auto";
  for (const key of new Set([...Object.keys(current.bubble),...Object.keys(next.bubble)])) if (key !== "bodyStyle") Object.assign(out.bubble, { [key]: merge(maps(current)[`bubble.${key}`],maps(next)[`bubble.${key}`]) });
  // Decoration files are keyed by layer/family ID, rather than role.
  for (const role of roles) {
    const spec = next.bubble.designs[role];
    if (!spec || typeof spec !== "object") continue;
    for (const id of [spec.familyId, ...getBubbleDecorationLayers(spec).map(layer => layer.id)]) {
      const file = next.bubble.decorationSources[id];
      if (file) out.bubble.decorationSources[id] = file;
    }
  }
  return out;
}
