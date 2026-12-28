import type { ThemeStartPayload } from "@/lib/theme/templates";
import type { ThemePlatform } from "@/lib/theme/types";

type Mode = "user" | "admin";
export type TakenTemplateStart = ThemeStartPayload & { fromSession?: true };

export function entryPolicy(mode: Mode) {
  return mode === "admin"
    ? { readUrlJob: false, autosave: "clear" } as const
    : { readUrlJob: true, autosave: "read" } as const;
}

type StartDecision =
  | { source: "session"; consumeRequest: boolean }
  | { source: "request" | "ai" | "url"; consumeRequest: true; payload: ThemeStartPayload; session: ThemeStartPayload };

// URL의 AI 작업과 다른 템플릿을 섞으면 직전 내 템플릿을 덮어쓸 수 있다.
export function decideStart({ mode, aiJobId, urlStart, oneShotRequest, lastPlatform }: {
  mode: Mode;
  urlStart?: ThemeStartPayload | null;
  aiJobId: string | null;
  oneShotRequest: ThemeStartPayload | null;
  lastPlatform: ThemePlatform;
}): StartDecision {
  if (!entryPolicy(mode).readUrlJob) aiJobId = null;
  const request = oneShotRequest && (!oneShotRequest.editMode || oneShotRequest.editMode === mode) ? oneShotRequest : null;
  const matching = request && (request.aiJobId ?? null) === aiJobId ? request : null;
  let payload: ThemeStartPayload;
  // Recovery tokens are resolved before this payload is applied in useEditorBootstrap.
  const url = mode === "user" && !aiJobId ? urlStart : null;
  if (url) payload = url;
  else if (matching) payload = matching;
  else if (aiJobId) payload = { templateId: "basic", platform: lastPlatform, editMode: mode, aiJobId };
  else return { source: "session", consumeRequest: Boolean(request) };
  const session = { ...payload, editMode: mode };
  delete session.autosaveAction;
  delete session.handoffId;
  delete session.aiJobId;
  delete session.urlTemplate;
  delete session.intent;
  delete session.focus;
  return { source: url ? "url" : matching ? "request" : "ai", consumeRequest: true, payload, session };
}

export function sessionStart(session: ThemeStartPayload | null): TakenTemplateStart | null {
  if (!session) return null;
  const copy = { ...session, fromSession: true as const };
  delete copy.handoffId;
  delete copy.aiJobId;
  return copy;
}

type EntryDecision<T> =
  | { source: "prompt"; record: T }
  | { source: "autosave"; record: T; clearAiJob: boolean; expectedUpdatedAt: number }
  | { source: "empty" }
  | { source: "template"; payload: TakenTemplateStart; expectedUpdatedAt: number | null; deferredReplacement: boolean };

// 복구 토큰이 없거나 복구하지 못한 뒤에만 호출한다. 모달 응답은 같은 레코드에 적용한다.
export function decideEntry<T extends { updatedAt: number }>({ mode, start, autosave, answer }: {
  mode: Mode;
  start: TakenTemplateStart | null;
  autosave: T | null;
  answer?: "resume" | "replace";
}): EntryDecision<T> {
  // 관리자는 서버 기준선을 유지하기 위해 명시적 저장만 쓴다.
  const record = entryPolicy(mode).autosave === "clear" ? null : autosave;
  if (record) {
    const action = !start || start.fromSession ? "resume" : start.autosaveAction ?? answer;
    if (!action) return { source: "prompt", record };
    if (action === "resume") return { source: "autosave", record, clearAiJob: answer === "resume", expectedUpdatedAt: record.updatedAt };
  }
  if (!start) return { source: "empty" };
  // 첫 수정 전까지 기존 작업을 지우지 않고, 저장 시 읽었던 버전을 조건으로 교체한다.
  return { source: "template", payload: start, expectedUpdatedAt: record?.updatedAt ?? null, deferredReplacement: Boolean(record) };
}

// 지원하지 않는 스키마는 읽은 버전을 승인하지 않아 이후 저장이 stale로 거절된다.
export function restoredVersion(expectedUpdatedAt: number, applied: boolean) {
  return applied ? expectedUpdatedAt : null;
}

export function templateAttempt(restarts: number) {
  if (restarts > 2) return "error";
  return restarts === 0 ? "use-handoff" : "reload";
}

export function savedAiJobToRestore(savedJob: string | undefined | null, hasUrlJob: boolean) {
  return hasUrlJob ? null : savedJob;
}
