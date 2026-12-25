// @vitest-environment happy-dom
import { renderHook, waitFor } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const readAutosaveDraft = vi.fn();
const clearAutosaveDraft = vi.fn(async () => undefined);
const getUserTemplate = vi.fn();
const getMetadata = vi.fn();
const hydrateUploads = vi.fn();
vi.mock("@/lib/theme/project/autosaveDraft", () => ({
  readAutosaveDraft: (...args: unknown[]) => readAutosaveDraft(...args),
  clearAutosaveDraft: () => clearAutosaveDraft(),
}));
vi.mock("@/lib/theme/project/recoveryDraft", () => ({ readRecoveryDraft: vi.fn(async () => null), clearRecoveryDraft: vi.fn(async () => undefined) }));
vi.mock("@/lib/theme/userTemplates", () => ({ getUserTemplate: (...args: unknown[]) => getUserTemplate(...args) }));
vi.mock("@/lib/theme/project/catalogPreviewHydration", () => ({ hydrateCatalogPreviewUrls: vi.fn(async (uploads: unknown) => uploads) }));
vi.mock("@/lib/theme/systemTemplates", () => ({
  systemTemplateRepository: {
    getMetadata: (...args: unknown[]) => getMetadata(...args),
    getVariantMetadataByBundle: vi.fn(async () => null),
    get: vi.fn(),
    hydrateUploads: (...args: unknown[]) => hydrateUploads(...args),
    prewarmUploads: vi.fn(async () => undefined),
  },
}));

import { editorSessionStorageKey } from "@/components/project/editorSession";
import { useEditorBootstrap } from "@/components/project/hooks/useEditorBootstrap";
import { hydratePreviewSlots } from "@/components/project/previewSlotHydration";
import { claimTemplateStartHandoff, commitTemplateStartHandoff, createTemplateStartHandoff, prepareTemplateStart, type TemplateStartTarget } from "@/components/project/templateStartHandoff";
import { loadSystemTemplateStart, loadUserTemplateStart } from "@/components/template/templateStartPreparation";
import { getThemeSlots, templateStartStorageKey, type ThemeStartPayload } from "@/lib/theme/templates";

const mainBackground = getThemeSlots("android").find((slot) => slot.role === "main_background")!.id;
const uploadRefs = { [mainBackground]: [{ id: "bg", fileName: "bg.png", mimeType: "image/png", size: 1, storagePath: "bg.png" }] };
const bubbleEdits = { geometry: {}, markers: {}, insets: {}, stretch: {}, flipX: {} };

const systemRecord = (updatedAt = 2) => ({
  id: "v-android", bundleId: "bundle-1", title: "봄 템플릿", baseTemplateId: "basic", platform: "android", status: "published", visibility: "public", pricingType: "free",
  tags: [], createdAt: 1, updatedAt, overrides: { colors: {}, uploads: {}, candidateSelections: {}, uploadRefs, bubbleEdits },
});
const userRecord = (updatedAt = 2) => ({
  id: "user-template:1", name: "내 템플릿", templateId: "basic", platform: "android", createdAt: 1, updatedAt, colors: {}, candidateSelections: {},
  uploads: { [mainBackground]: [{ id: "bg", file: new File(["bg"], "bg.png") }] }, bubbleEdits, bubbleDesigns: {}, bubbleDecorationSources: {},
});
const systemPayload: ThemeStartPayload = { templateId: "basic", platform: "android", systemTemplateId: "v-android", systemTemplateBundleId: "bundle-1", editMode: "user" };
const userPayload: ThemeStartPayload = { templateId: "basic", platform: "android", userTemplateId: "user-template:1" };

function createOptions() {
  return {
    hydratePreviewUploads: vi.fn(hydratePreviewSlots), mode: "user" as const, onRecoveryRestored: vi.fn(), requestAutosaveDecision: vi.fn(async () => "discard" as const),
    onAutosaveArmed: vi.fn(), onAutosaveRestored: vi.fn(), resumeToken: null, onRestored: vi.fn(), setInitialLoadState: vi.fn(), setNotice: vi.fn(),
  };
}
type Options = ReturnType<typeof createOptions>;
const targetOf = (payload: ThemeStartPayload, revision = 2): TemplateStartTarget => ({
  mode: "user", baseTemplateId: payload.templateId, platform: payload.platform, systemTemplateId: payload.systemTemplateId, systemTemplateBundleId: payload.systemTemplateBundleId, userTemplateId: payload.userTemplateId, revision,
});
const store = (payload: ThemeStartPayload) => localStorage.setItem(templateStartStorageKey, JSON.stringify(payload));
const statuses = (options: Options) => options.setInitialLoadState.mock.calls.map(([state]) => state.status);
const lastDraft = (options: Options) => options.onRestored.mock.calls.at(-1)?.[0].draft;
const run = async (options: Options, wrapper?: typeof StrictMode) => {
  const view = renderHook(() => useEditorBootstrap(options as never), wrapper ? { wrapper } : undefined);
  await waitFor(() => expect(options.onAutosaveArmed).toHaveBeenCalled());
  return view;
};

let handoffId = "";
beforeEach(() => {
  localStorage.clear();
  readAutosaveDraft.mockReset().mockResolvedValue(null);
  clearAutosaveDraft.mockClear();
  getUserTemplate.mockReset();
  getMetadata.mockReset().mockImplementation(async () => systemRecord());
  hydrateUploads.mockReset().mockImplementation(async (_refs, [slotId]: string[]) => ({ [slotId]: [{ id: "bg", file: new File(["bg"], "bg.png") }] }));
});
afterEach(() => {
  commitTemplateStartHandoff(handoffId);
  vi.restoreAllMocks();
});

const startSystem = (extra: Partial<ThemeStartPayload> = {}, revision = 2) => {
  handoffId = createTemplateStartHandoff(targetOf(systemPayload, revision), (isWanted) => loadSystemTemplateStart("v-android", isWanted));
  store({ ...systemPayload, ...extra, handoffId });
};

describe("시스템 템플릿 인계", () => {
  it("갤러리에서 시작한 요청을 이어 받아 같은 원본을 다시 받지 않고, 원격 참조를 보존한다", async () => {
    startSystem();
    const options = createOptions();
    await run(options);
    expect(getMetadata).toHaveBeenCalledOnce();
    expect(hydrateUploads).toHaveBeenCalledOnce();
    expect(lastDraft(options).remoteUploadRefs).toEqual(uploadRefs);
    expect(lastDraft(options).uploads[mainBackground][0].file).toBeInstanceOf(File);
    expect(statuses(options).at(-1)).toBe("ready");
  });

  it("일회성 ID는 세션에 남지 않고 두 번째 진입에서 준비물을 다시 쓰지 않는다", async () => {
    startSystem();
    await run(createOptions());
    expect(localStorage.getItem(templateStartStorageKey)).toBeNull();
    expect(localStorage.getItem(editorSessionStorageKey("user"))).not.toContain("handoffId");
    expect(claimTemplateStartHandoff(handoffId, "user", systemPayload)).toBeNull();
    await run(createOptions());
    expect(getMetadata).toHaveBeenCalledTimes(2);
  });

  it("세션 사본에 섞인 ID로는 준비물을 꺼내지 못한다", async () => {
    startSystem();
    localStorage.setItem(editorSessionStorageKey("user"), localStorage.getItem(templateStartStorageKey)!);
    localStorage.removeItem(templateStartStorageKey);
    await run(createOptions());
    expect(getMetadata).toHaveBeenCalledTimes(2);
  });

  it.each([
    ["버전이 다르면", () => startSystem({}, 1)],
    ["다른 탭의 ID면", () => { startSystem(); store({ ...systemPayload, handoffId: "from-another-tab" }); }],
  ])("%s 저장소에서 다시 읽는다", async (_name, prepare) => {
    prepare();
    const options = createOptions();
    await run(options);
    expect(getMetadata).toHaveBeenCalledTimes(2);
    expect(statuses(options).at(-1)).toBe("ready");
  });

  it("준비가 실패해도 기존 경로로 연다", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    getMetadata.mockRejectedValueOnce(new Error("offline"));
    startSystem();
    const options = createOptions();
    await run(options);
    expect(statuses(options).at(-1)).toBe("ready");
  });

  it("Strict Mode 재실행은 같은 준비물과 replace 결정을 이어 쓰고, 편집 전에는 기존 최근 작업을 지우지 않는다", async () => {
    readAutosaveDraft.mockResolvedValue({ updatedAt: 77 });
    startSystem({ autosaveAction: "replace" });
    const options = createOptions();
    const { unmount } = await run(options, StrictMode);
    expect(getMetadata).toHaveBeenCalledOnce();
    expect(hydrateUploads).toHaveBeenCalledOnce();
    expect(options.requestAutosaveDecision).not.toHaveBeenCalled();
    expect(options.onAutosaveArmed.mock.calls).toEqual([[77]]);
    unmount();
    expect(clearAutosaveDraft).not.toHaveBeenCalled();
  });

  it("다른 탭이 최근 작업을 남겼으면 준비물이 있어도 답을 받기 전에는 아무것도 적용하지 않는다", async () => {
    readAutosaveDraft.mockResolvedValue({ updatedAt: 77 });
    startSystem();
    const options = createOptions();
    options.requestAutosaveDecision.mockReturnValue(new Promise(() => {}));
    const { unmount } = renderHook(() => useEditorBootstrap(options as never));
    await waitFor(() => expect(options.requestAutosaveDecision).toHaveBeenCalled());
    expect(options.onRestored).not.toHaveBeenCalled();
    unmount();
  });
});

describe("내 템플릿 시작", () => {
  it("최종 초안을 적용하기 전에는 ready가 되지 않는다", async () => {
    let finish!: (record: unknown) => void;
    getUserTemplate.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    store(userPayload);
    const options = createOptions();
    renderHook(() => useEditorBootstrap(options as never));
    await waitFor(() => expect(getUserTemplate).toHaveBeenCalled());
    expect(statuses(options)).toEqual(["loading"]);
    finish(userRecord());
    await waitFor(() => expect(statuses(options)).toEqual(["loading", "ready"]));
    // ready는 저장한 업로드가 들어간 초안을 넘긴 다음에만 온다.
    expect(lastDraft(options).uploads[mainBackground]).toHaveLength(1);
    expect(options.onRestored.mock.invocationCallOrder.at(-1)!).toBeLessThan(options.setInitialLoadState.mock.invocationCallOrder.at(-1)!);
  });

  it.each([
    ["같은 버전이면 갤러리가 쥔 File을 쓰고", 2, true],
    ["그사이 다시 저장됐으면 저장본을 쓴다", 3, false],
  ])("%s", async (_name, storedVersion, reuses) => {
    const held = userRecord();
    const stored = userRecord(storedVersion);
    getUserTemplate.mockResolvedValue(stored);
    handoffId = createTemplateStartHandoff(targetOf(userPayload), () => ({ userRecord: held as never }));
    store({ ...userPayload, handoffId });
    const options = createOptions();
    await run(options);
    expect(lastDraft(options).uploads[mainBackground][0].file).toBe((reuses ? held : stored).uploads[mainBackground][0].file);
  });

  it.each([
    ["삭제됐으면", () => getUserTemplate.mockResolvedValue(null)],
    ["읽지 못하면", () => getUserTemplate.mockRejectedValue(new Error("idb"))],
  ])("%s 기본 테마로 열지 않고 복구 화면을 보인다", async (_name, arrange) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    arrange();
    handoffId = createTemplateStartHandoff(targetOf(userPayload), () => ({ userRecord: userRecord() as never }));
    store({ ...userPayload, handoffId });
    const options = createOptions();
    await run(options);
    expect(statuses(options)).toEqual(["loading", "error"]);
    expect(options.setInitialLoadState.mock.calls.at(-1)?.[0].detail).toBeTruthy();
  });
});

it("미리보기 URL은 갤러리가 놓아도 인계 항목이 놓을 때까지 유지된다", async () => {
  const { acquireSharedImageUrl, releaseSharedImageUrl } = await import("@/lib/theme/preview/sharedImageCache");
  const revoke = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
  const record = userRecord();
  const file = record.uploads[mainBackground][0].file;
  const galleryUrl = acquireSharedImageUrl(file);
  prepareTemplateStart(targetOf(userPayload), () => loadUserTemplateStart(record as never));
  releaseSharedImageUrl(galleryUrl);
  expect(revoke).not.toHaveBeenCalled();
  // 다른 대상을 준비하면 이전 항목이 폐기되며 마지막 참조가 풀린다.
  handoffId = createTemplateStartHandoff(targetOf(systemPayload), () => ({}));
  expect(revoke).toHaveBeenCalledExactlyOnceWith(galleryUrl);
});
