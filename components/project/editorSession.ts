import { readLastPlatform } from "@/components/project/lastPlatform";
import { readTemplateStartPayload } from "@/lib/theme/project/state";
import { templateStartStorageKey, type ThemeStartPayload } from "@/lib/theme/templates";

export const editorSessionStorageKey = (mode: "user" | "admin") => `kakaotalk-theme-maker:editor-session:${mode}:v1`;

/** `fromSession`이면 새로 고른 시작이 아니라 마지막 편집 출처의 사본이다(새로고침·`/edit` 직접 진입). */
export type TakenTemplateStart = ThemeStartPayload & { fromSession?: true };

/**
 * `aiJobId`는 지금 주소의 `?aiJob`이다. 주소가 AI 작업을 가리키면 그 작업의 시작 요청만 받아들이고, 없으면 기본 템플릿에서
 * 시작한다. 세션 사본이나 다른 시작 요청을 쓰면 직전에 열었던 템플릿이 AI 테마 대신 열리고, 그 템플릿을 덮어쓸 수도 있다.
 */
export function takeTemplateStartPayload(mode: "user" | "admin", aiJobId: string | null = null): TakenTemplateStart | null {
  const storedPayload = readTemplateStartPayload(templateStartStorageKey);
  const isForMode = storedPayload && (!storedPayload.editMode || storedPayload.editMode === mode);
  const isForThisEntry = isForMode && (storedPayload.aiJobId ?? null) === aiJobId;
  // 편집기가 가져가기 전에 떠난 시작 요청이다. 남겨 두면 다음 진입에서 엉뚱한 테마가 열린다.
  if (isForMode && !isForThisEntry) localStorage.removeItem(templateStartStorageKey);
  const pendingPayload: ThemeStartPayload | null = isForThisEntry
    ? storedPayload
    : aiJobId ? { templateId: "basic", platform: readLastPlatform(), editMode: mode, aiJobId } : null;
  if (pendingPayload) {
    // autosaveAction은 이 1회성 payload에서만 유효하다. 영속 세션 사본에 그대로 남기면, 다음에
    // 이 사본으로 폴백해서 읽을 때(예: 리마운트) 오래된 resume/replace 결정이 재사용되어 조용히
    // 잘못 복원되거나 다이얼로그가 뜻하지 않게 다시 뜬다. 세션에는 액션을 빼고 저장한다.
    const persistablePayload: ThemeStartPayload = { ...pendingPayload, editMode: mode };
    delete persistablePayload.autosaveAction;
    delete persistablePayload.handoffId;
    delete persistablePayload.aiJobId;
    persistEditorSession(mode, persistablePayload);
    localStorage.removeItem(templateStartStorageKey);
    return pendingPayload;
  }

  // 세션 폴백은 새 시작이 아니다. 섞여 들어온 ID로 메모리의 준비물을 꺼내지 못하게 한다.
  const sessionPayload = readTemplateStartPayload(editorSessionStorageKey(mode));
  if (!sessionPayload) return null;
  delete sessionPayload.handoffId;
  delete sessionPayload.aiJobId;
  return { ...sessionPayload, fromSession: true };
}

/** 편집기가 가져가기 전에 되돌아간 시작 요청을 거둔다. 그사이 다른 시작이 썼으면 그대로 둔다. */
export function discardPendingTemplateStart(handoffId: string) {
  if (readTemplateStartPayload(templateStartStorageKey)?.handoffId === handoffId) localStorage.removeItem(templateStartStorageKey);
}

export function persistEditorSession(mode: "user" | "admin", payload: ThemeStartPayload) {
  localStorage.setItem(editorSessionStorageKey(mode), JSON.stringify(payload));
}
