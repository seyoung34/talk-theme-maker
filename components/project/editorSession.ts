import { readTemplateStartPayload } from "@/lib/theme/project/state";
import { templateStartStorageKey, type ThemeStartPayload } from "@/lib/theme/templates";

export const editorSessionStorageKey = (mode: "user" | "admin") => `kakaotalk-theme-maker:editor-session:${mode}:v1`;

export function takeTemplateStartPayload(mode: "user" | "admin") {
  const pendingPayload = readTemplateStartPayload(templateStartStorageKey);
  if (pendingPayload && (!pendingPayload.editMode || pendingPayload.editMode === mode)) {
    // autosaveAction은 이 1회성 payload에서만 유효하다. 영속 세션 사본에 그대로 남기면, 다음에
    // 이 사본으로 폴백해서 읽을 때(예: 리마운트) 오래된 resume/replace 결정이 재사용되어 조용히
    // 잘못 복원되거나 다이얼로그가 뜻하지 않게 다시 뜬다. 세션에는 액션을 빼고 저장한다.
    const persistablePayload: ThemeStartPayload = { ...pendingPayload, editMode: mode };
    delete persistablePayload.autosaveAction;
    delete persistablePayload.handoffId;
    persistEditorSession(mode, persistablePayload);
    localStorage.removeItem(templateStartStorageKey);
    return pendingPayload;
  }

  // 세션 폴백은 새 시작이 아니다. 섞여 들어온 ID로 메모리의 준비물을 꺼내지 못하게 한다.
  const sessionPayload = readTemplateStartPayload(editorSessionStorageKey(mode));
  if (sessionPayload) delete sessionPayload.handoffId;
  return sessionPayload;
}

/** 편집기가 가져가기 전에 되돌아간 시작 요청을 거둔다. 그사이 다른 시작이 썼으면 그대로 둔다. */
export function discardPendingTemplateStart(handoffId: string) {
  if (readTemplateStartPayload(templateStartStorageKey)?.handoffId === handoffId) localStorage.removeItem(templateStartStorageKey);
}

export function persistEditorSession(mode: "user" | "admin", payload: ThemeStartPayload) {
  localStorage.setItem(editorSessionStorageKey(mode), JSON.stringify(payload));
}
