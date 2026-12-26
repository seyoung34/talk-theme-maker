import { readLastPlatform } from "@/components/project/lastPlatform";
import { readTemplateStartPayload } from "@/lib/theme/project/state";
import { templateStartStorageKey, type ThemeStartPayload } from "@/lib/theme/templates";

import { decideStart, sessionStart, type TakenTemplateStart } from "./editorEntryDecision";
export type { TakenTemplateStart } from "./editorEntryDecision";

export const editorSessionStorageKey = (mode: "user" | "admin") => `kakaotalk-theme-maker:editor-session:${mode}:v1`;

export function takeTemplateStartPayload(mode: "user" | "admin", aiJobId: string | null = null): TakenTemplateStart | null {
  const decision = decideStart({
    mode,
    aiJobId,
    oneShotRequest: readTemplateStartPayload(templateStartStorageKey),
    lastPlatform: readLastPlatform(),
  });
  if (decision.source !== "session") persistEditorSession(mode, decision.session);
  if (decision.consumeRequest) localStorage.removeItem(templateStartStorageKey);
  return decision.source === "session" ? sessionStart(readTemplateStartPayload(editorSessionStorageKey(mode))) : decision.payload;
}

/** 편집기가 가져가기 전에 되돌아간 시작 요청을 거둔다. 그사이 다른 시작이 썼으면 그대로 둔다. */
export function discardPendingTemplateStart(handoffId: string) {
  if (readTemplateStartPayload(templateStartStorageKey)?.handoffId === handoffId) localStorage.removeItem(templateStartStorageKey);
}

export function persistEditorSession(mode: "user" | "admin", payload: ThemeStartPayload) {
  localStorage.setItem(editorSessionStorageKey(mode), JSON.stringify(payload));
}
