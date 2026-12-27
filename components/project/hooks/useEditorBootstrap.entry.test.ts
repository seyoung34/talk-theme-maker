// @vitest-environment happy-dom
import { renderHook, waitFor } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** 무엇을 열지 정하는 규칙: 새 시작 요청, 세션 사본(새로고침·직접 진입), `?aiJob`, 최근 작업. */
const readAutosaveDraft = vi.fn();
const clearAutosaveDraft = vi.fn(async () => undefined);
const getUserTemplate = vi.fn(async () => null);
const readVariant = vi.fn();
const getMetadata = vi.fn(async () => null);
vi.mock("@/lib/theme/project/autosaveDraft", () => ({ readAutosaveDraft: () => readAutosaveDraft(), clearAutosaveDraft: () => clearAutosaveDraft() }));
vi.mock("@/lib/theme/project/recoveryDraft", () => ({ readRecoveryDraft: vi.fn(async () => null), clearRecoveryDraft: vi.fn(async () => undefined) }));
vi.mock("@/lib/theme/userTemplates", () => ({ getUserTemplate: () => getUserTemplate() }));
vi.mock("@/lib/theme/project/catalogPreviewHydration", () => ({ hydrateCatalogPreviewUrls: async (uploads: unknown) => uploads }));
vi.mock("@/lib/theme/systemTemplates", () => ({ systemTemplateRepository: { getMetadata: () => getMetadata(), getVariantMetadataByBundle: (...args: unknown[]) => readVariant(...args), get: vi.fn() } }));

import { editorSessionStorageKey } from "@/components/project/editorSession";
import { useEditorBootstrap } from "@/components/project/hooks/useEditorBootstrap";
import { createInitialThemeDraft } from "@/lib/theme/project/draft";
import { templateStartStorageKey, type ThemeStartPayload } from "@/lib/theme/templates";

const systemSession: ThemeStartPayload = { templateId: "basic", platform: "android", systemTemplateId: "pastel-glass", systemTemplateBundleId: "bundle-1", editMode: "user" };
const userSession: ThemeStartPayload = { templateId: "basic", platform: "android", userTemplateId: "user-template:1", editMode: "user" };
const recentWork = () => ({
  id: "editor-autosave:user", version: 1, mode: "user", createdAt: 1, updatedAt: 77, expiresAt: 9999999999999,
  source: { templateId: "basic", platform: "android", templateName: "하던 작업" }, editor: { activeSection: "main", activeGroup: "background" },
  draft: createInitialThemeDraft("android", "basic"),
});
const saveSession = (payload: ThemeStartPayload) => localStorage.setItem(editorSessionStorageKey("user"), JSON.stringify(payload));
const saveStart = (payload: ThemeStartPayload) => localStorage.setItem(templateStartStorageKey, JSON.stringify(payload));

function createOptions(decision: "resume" | "replace" = "replace") {
  return {
    hydratePreviewUploads: vi.fn(async () => ({})), mode: "user" as const, onRecoveryRestored: vi.fn(), requestAutosaveDecision: vi.fn(async () => decision),
    onAutosaveArmed: vi.fn(), onAutosaveRestored: vi.fn(), onUrlStart: vi.fn(), onAiJobStart: vi.fn(), resumeToken: null, onRestored: vi.fn(), setInitialLoadState: vi.fn(), setNotice: vi.fn(),
  };
}
type Options = ReturnType<typeof createOptions>;
const statuses = (options: Options) => options.setInitialLoadState.mock.calls.map(([state]) => state.status);
const run = async (options: Options, wrapper?: typeof StrictMode) => {
  renderHook(() => useEditorBootstrap(options as never), wrapper ? { wrapper } : undefined);
  await waitFor(() => expect(options.onAutosaveArmed).toHaveBeenCalled());
};

beforeEach(() => {
  localStorage.clear();
  readAutosaveDraft.mockReset().mockResolvedValue(null);
  window.history.replaceState({}, "", "/edit");
});
afterEach(() => { window.history.replaceState({}, "", "/"); vi.clearAllMocks(); });

describe("template URL", () => {
  const id = "11111111-1111-1111-1111-111111111111";
  beforeEach(() => {
    readVariant.mockReset();
    window.history.replaceState({}, "", "/edit?template=" + id + "&platform=ios&intent=download&focus=bubble&utm_source=test");
  });

  it.each([{ status: "draft", visibility: "public" }, { status: "published", visibility: "private" }])("rejects unpublished metadata %# even when RLS allows it", async metadata => {
    readVariant.mockResolvedValue(metadata);
    const options = createOptions();
    await run(options);
    expect(statuses(options).at(-1)).toBe("error");
    expect(options.onUrlStart).not.toHaveBeenCalled();
    expect(window.location.search).toContain(id);
  });

  it("uses a public fallback once in StrictMode and remembers just the resolved variant", async () => {
    readVariant.mockResolvedValueOnce(null).mockResolvedValue({
      id: "v", bundleId: id, platform: "android", title: "test", tags: [], status: "published", visibility: "public",
      baseTemplateId: "basic", overrides: { colors: {}, candidateSelections: {}, uploadRefs: {}, bubbleEdits: { geometry: {}, markers: {}, insets: {}, stretch: {}, flipX: {}, designs: {} } },
    });
    const options = createOptions();
    await run(options, StrictMode);
    expect(readVariant.mock.calls).toEqual([[id, "ios"], [id, "android"]]);
    expect(options.onUrlStart).toHaveBeenCalledOnce();
    expect(options.onUrlStart).toHaveBeenCalledWith(expect.objectContaining({ intent: "download", platform: "android" }));
    expect(window.location.search).toBe("?utm_source=test");
    const saved = JSON.parse(localStorage.getItem(editorSessionStorageKey("user"))!);
    expect(saved.systemTemplateId).toBe("v");
    expect(saved.intent).toBeUndefined();
    expect(saved.urlTemplate).toBeUndefined();
  });

  it("drops intent when recent work wins", async () => {
    readAutosaveDraft.mockResolvedValue(recentWork());
    const options = createOptions("resume");
    await run(options);
    expect(options.onUrlStart).not.toHaveBeenCalled();
    expect(readVariant).not.toHaveBeenCalled();
    expect(window.location.search).toBe("?utm_source=test");
  });
});

describe("`/edit?aiJob` 진입", () => {
  beforeEach(() => window.history.replaceState({}, "", "/edit?aiJob=engine-1"));

  it.each([["시스템 템플릿", systemSession], ["내 템플릿", userSession]])("직전에 연 %s을 읽지 않고 빈 기본 상태에서 결과를 기다린다", async (_name, session) => {
    saveSession(session);
    const options = createOptions();
    await run(options);
    expect(getMetadata).not.toHaveBeenCalled();
    expect(getUserTemplate).not.toHaveBeenCalled();
    expect(options.onRestored).toHaveBeenCalledOnce();
    expect(options.onRestored.mock.calls[0][0]).toMatchObject({ templateId: "basic", activeUserTemplate: null, activeSystemTemplate: null, systemTemplateBundleId: null, sourceSystemTemplateBundleId: null, projectName: null, aiProject: null });
    expect(options.onAiJobStart.mock.calls).toEqual([["engine-1", { replacesRecentWork: false }]]);
    // 결과를 적용하기 전에 열리면 다른 테마가 보인다. ready는 결과를 적용한 쪽이 정한다.
    expect(new Set(statuses(options))).toEqual(new Set(["loading"]));
    // 다음 새로고침에서도 직전 템플릿으로 돌아가지 않는다.
    const saved = JSON.parse(localStorage.getItem(editorSessionStorageKey("user"))!);
    expect(saved).toMatchObject({ templateId: "basic" });
    expect(saved).not.toHaveProperty("userTemplateId");
    expect(saved).not.toHaveProperty("aiJobId");
  });

  it("다른 테마의 시작 요청이 남아 있어도 AI 작업을 연다", async () => {
    saveStart(systemSession);
    const options = createOptions();
    await run(options);
    expect(getMetadata).not.toHaveBeenCalled();
    expect(options.onAiJobStart).toHaveBeenCalledOnce();
    expect(localStorage.getItem(templateStartStorageKey)).toBeNull();
  });

  it("최근 작업이 있으면 묻고, 새 테마를 고르면 지우지 않고 첫 저장 때 교체한다", async () => {
    readAutosaveDraft.mockResolvedValue(recentWork());
    const options = createOptions("replace");
    await run(options);
    expect(options.requestAutosaveDecision).toHaveBeenCalledOnce();
    expect(clearAutosaveDraft).not.toHaveBeenCalled();
    expect(options.onAiJobStart.mock.calls).toEqual([["engine-1", { replacesRecentWork: true }]]);
    expect(options.onAutosaveArmed.mock.calls).toEqual([[77, true]]);
  });

  it("이어서 편집을 고르면 AI 결과를 불러오지 않고 주소에서도 지운다", async () => {
    readAutosaveDraft.mockResolvedValue(recentWork());
    const options = createOptions("resume");
    await run(options);
    expect(options.onAiJobStart).not.toHaveBeenCalled();
    expect(options.onRestored).toHaveBeenCalledOnce();
    expect(options.onRestored.mock.calls[0][0].projectName).toBe("하던 작업");
    expect(statuses(options).at(-1)).toBe("ready");
    expect(window.location.search).toBe("");
  });

  it("갤러리에서 이미 답했으면 다시 묻지 않는다(Strict Mode 재실행 포함)", async () => {
    readAutosaveDraft.mockResolvedValue(recentWork());
    saveStart({ templateId: "basic", platform: "ios", editMode: "user", aiJobId: "engine-1", autosaveAction: "replace" });
    const options = createOptions();
    await run(options, StrictMode);
    expect(options.requestAutosaveDecision).not.toHaveBeenCalled();
    expect(options.onRestored.mock.calls.at(-1)?.[0].platform).toBe("ios");
    expect(options.onAiJobStart).toHaveBeenLastCalledWith("engine-1", { replacesRecentWork: true });
  });
});

describe("새로고침·`/edit` 직접 진입", () => {
  it("세션 사본이 있어도 묻지 않고 최근 작업을 바로 복원한다", async () => {
    saveSession(systemSession);
    readAutosaveDraft.mockResolvedValue(recentWork());
    const options = createOptions();
    await run(options);
    expect(options.requestAutosaveDecision).not.toHaveBeenCalled();
    expect(getMetadata).not.toHaveBeenCalled();
    expect(options.onAutosaveRestored).toHaveBeenCalledOnce();
    expect(options.onAutosaveArmed.mock.calls).toEqual([[77]]);
    expect(options.setNotice).toHaveBeenLastCalledWith({ tone: "success", message: "이전 편집을 이어서 열었어요" });
  });

  it("가져가지 않은 AI 시작 요청은 주소가 다르면 버린다", async () => {
    saveStart({ templateId: "basic", platform: "ios", editMode: "user", aiJobId: "engine-1", autosaveAction: "replace" });
    readAutosaveDraft.mockResolvedValue(recentWork());
    const options = createOptions();
    await run(options);
    expect(options.onAiJobStart).not.toHaveBeenCalled();
    expect(options.onAutosaveRestored).toHaveBeenCalledOnce();
    expect(localStorage.getItem(templateStartStorageKey)).toBeNull();
  });

  it("새로 고른 템플릿이 있으면 자동 복원하지 않고 묻는다", async () => {
    saveStart(systemSession);
    readAutosaveDraft.mockResolvedValue(recentWork());
    const options = createOptions();
    await run(options);
    expect(options.requestAutosaveDecision).toHaveBeenCalledOnce();
    expect(options.onAutosaveRestored).not.toHaveBeenCalled();
  });
});
