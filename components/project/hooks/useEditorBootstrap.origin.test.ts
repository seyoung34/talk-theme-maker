// @vitest-environment happy-dom
import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const takeTemplateStartPayload = vi.fn();
const readAutosaveDraft = vi.fn();
const getUserTemplate = vi.fn();
const readRecoveryDraft = vi.fn();
const restoreTemplateAiProject = vi.fn();
vi.mock("@/lib/theme/engineResult/restoreTemplateAiProject", () => ({ restoreTemplateAiProject: (...args: unknown[]) => restoreTemplateAiProject(...args) }));

vi.mock("@/components/project/editorSession", () => ({
  persistEditorSession: vi.fn(),
  takeTemplateStartPayload: (...args: unknown[]) => takeTemplateStartPayload(...args),
}));
vi.mock("@/lib/theme/project/autosaveDraft", () => ({
  readAutosaveDraft: (...args: unknown[]) => readAutosaveDraft(...args),
  clearAutosaveDraft: vi.fn(async () => undefined),
}));
vi.mock("@/lib/theme/project/recoveryDraft", () => ({
  readRecoveryDraft: (...args: unknown[]) => readRecoveryDraft(...args),
  clearRecoveryDraft: vi.fn(async () => undefined),
}));
vi.mock("@/lib/theme/userTemplates", () => ({ getUserTemplate: (...args: unknown[]) => getUserTemplate(...args) }));
vi.mock("@/lib/theme/project/catalogPreviewHydration", () => ({ hydrateCatalogPreviewUrls: vi.fn(async (uploads: unknown) => uploads) }));
vi.mock("@/lib/theme/systemTemplates", () => ({ systemTemplateRepository: { getMetadata: vi.fn(), get: vi.fn() } }));

import { useEditorBootstrap } from "@/components/project/hooks/useEditorBootstrap";
import { createInitialThemeDraft } from "@/lib/theme/project/draft";

const bundleA = "abcdef01-2345-6789-abcd-ef0123456789";

function createOptions() {
  return {
    hydratePreviewUploads: vi.fn(async () => ({})),
    mode: "user" as const,
    onRecoveryRestored: vi.fn(),
    requestAutosaveDecision: vi.fn(async () => "replace" as const),
    onAutosaveArmed: vi.fn(),
    onAutosaveRestored: vi.fn(),
    resumeToken: null,
    onRestored: vi.fn(),
    setInitialLoadState: vi.fn(), setNotice: vi.fn(),
  };
}

function userTemplateRecord(sourceSystemTemplateBundleId?: string | null) {
  return {
    id: "user-template:1", name: "내 템플릿", templateId: "basic", platform: "android", createdAt: 1, updatedAt: 2,
    colors: {}, uploads: {}, candidateSelections: {},
    bubbleEdits: { geometry: {}, markers: {}, insets: {}, stretch: {}, flipX: {} },
    bubbleDesigns: {}, bubbleDecorationSources: {},
    ...(sourceSystemTemplateBundleId === undefined ? {} : { sourceSystemTemplateBundleId }),
  };
}

function autosaveRecord(sourceSystemTemplateBundleId?: string) {
  return {
    id: "editor-autosave:user", version: 1, mode: "user", createdAt: 1, updatedAt: 2, expiresAt: 9999999999999,
    source: {
      templateId: "basic", platform: "android", templateName: "내 템플릿",
      activeUserTemplate: { id: "user-template:1", name: "내 템플릿", createdAt: 1 },
      ...(sourceSystemTemplateBundleId ? { sourceSystemTemplateBundleId } : {}),
    },
    editor: { activeSection: "main", activeGroup: "background" },
    draft: createInitialThemeDraft("android", "basic"),
  };
}

function recoveryRecord(sourceSystemTemplateBundleId?: string) {
  return {
    id: "editor-recovery:user", version: 1, createdAt: 1, updatedAt: 2, expiresAt: 9999999999999,
    resume: { reason: "login_required", token: "token", reopenExportDialog: true },
    editor: {
      mode: "user", templateId: "basic", platform: "android",
      activeUserTemplate: { id: "user-template:1", name: "내 템플릿", createdAt: 1 },
      ...(sourceSystemTemplateBundleId ? { sourceSystemTemplateBundleId } : {}),
      activeSection: "main", activeGroup: "background",
    },
    draft: createInitialThemeDraft("android", "basic"),
    exportOptions: { exportMode: "apk", name: "테마" },
  };
}

function lastOrigin(options: ReturnType<typeof createOptions>) {
  const origins = options.onRestored.mock.calls.map(([state]) => state.sourceSystemTemplateBundleId).filter((value) => value !== undefined);
  return origins.at(-1);
}

beforeEach(() => {
  restoreTemplateAiProject.mockReset().mockRejectedValue(new Error("gone"));
  takeTemplateStartPayload.mockReset();
  readAutosaveDraft.mockReset().mockResolvedValue(null);
  getUserTemplate.mockReset();
  readRecoveryDraft.mockReset().mockResolvedValue(null);
});

describe("useEditorBootstrap 시스템 템플릿 출처 복원", () => {
  it("restores linked AI panel separately and never replaces saved edits after hydration", async () => {
    const panel = { schema: 1, jobId: "engine", baseline: {}, appliedRevision: 1, appliedAt: new Date().toISOString() };
    takeTemplateStartPayload.mockReturnValue({ templateId: "basic", platform: "android", userTemplateId: "user-template:1" });
    const aiOrigin = { jobId: "engine", appliedManifestRevision: 2, baselineVersion: 1, baseline: { main_background: "saved" } };
    const record = { ...userTemplateRecord(), aiJobId: "engine", aiOrigin, colors: { "android-main-background": "#123456" } };
    getUserTemplate.mockResolvedValue(record);
    restoreTemplateAiProject.mockResolvedValue({ project: panel, manifest: {}, files: new Map() });
    const onTemplateAiRestored = vi.fn();
    const options = { ...createOptions(), onTemplateAiRestored };
    renderHook(() => useEditorBootstrap(options as never));
    await waitFor(() => expect(onTemplateAiRestored).toHaveBeenCalledWith(record.id, panel));
    expect(restoreTemplateAiProject).toHaveBeenCalledWith("engine", "android", "basic", expect.objectContaining({ aiOrigin }));
    expect(options.onRestored.mock.calls.at(-1)?.[0].activeUserTemplate.aiOrigin).toEqual(aiOrigin);
    expect(options.onRestored).toHaveBeenCalledTimes(2);
    expect(options.onRestored.mock.calls.at(-1)?.[0].draft.colors).toEqual(expect.objectContaining(record.colors));
    expect(options.requestAutosaveDecision).not.toHaveBeenCalled();
  });
  const restoreOptions = () => {
    takeTemplateStartPayload.mockReturnValue({ templateId: "basic", platform: "android", userTemplateId: "user-template:1" });
    getUserTemplate.mockResolvedValue({ ...userTemplateRecord(), aiJobId: "engine" });
    const session = { signal: new AbortController().signal, onFile: vi.fn(), done: vi.fn(), fail: vi.fn(), cancel: vi.fn() };
    const current = { id: "user-template:1" };
    const beginAiRestore = vi.fn((...args: [string, () => void]) => { void args; return session; });
    const options = { ...createOptions(), beginAiRestore, isActiveUserTemplate: (id: string) => id === current.id, onTemplateAiRestored: vi.fn() };
    return { session, current, beginAiRestore, options };
  };

  it("cancels an in-flight AI restore when the effect is cleaned up", async () => {
    const { session, options } = restoreOptions();
    restoreTemplateAiProject.mockReturnValue(new Promise(() => {}));
    const { unmount } = renderHook(() => useEditorBootstrap(options as never));
    await waitFor(() => expect(restoreTemplateAiProject).toHaveBeenCalled());
    unmount();
    expect(session.cancel).toHaveBeenCalled();
  });

  it("drops a late AI restore failure after another template is open", async () => {
    const { session, current, options } = restoreOptions();
    let reject!: (error: Error) => void;
    restoreTemplateAiProject.mockReturnValue(new Promise((_resolve, fail) => { reject = fail; }));
    renderHook(() => useEditorBootstrap(options as never));
    await waitFor(() => expect(restoreTemplateAiProject).toHaveBeenCalled());
    current.id = "user-template:2";
    reject(new Error("offline"));
    await waitFor(() => expect(session.cancel).toHaveBeenCalled());
    expect(session.fail).not.toHaveBeenCalled();
  });

  it("ignores an AI restore retry after another template is open", async () => {
    const { session, current, beginAiRestore, options } = restoreOptions();
    renderHook(() => useEditorBootstrap(options as never));
    await waitFor(() => expect(session.fail).toHaveBeenCalled());
    current.id = "user-template:2";
    beginAiRestore.mock.calls[0][1]();
    expect(beginAiRestore).toHaveBeenCalledTimes(1);
    expect(restoreTemplateAiProject).toHaveBeenCalledTimes(1);
    expect(session.cancel).toHaveBeenCalled();
  });
  it("keeps template bootstrap successful when linked AI metadata is unavailable", async () => {
    takeTemplateStartPayload.mockReturnValue({ templateId: "basic", platform: "android", userTemplateId: "user-template:1" });
    getUserTemplate.mockResolvedValue({ ...userTemplateRecord(), aiJobId: "gone" });
    const options = { ...createOptions(), onTemplateAiRestored: vi.fn() };
    renderHook(() => useEditorBootstrap(options as never));
    await waitFor(() => expect(options.onAutosaveArmed).toHaveBeenCalled());
    expect(options.onTemplateAiRestored).not.toHaveBeenCalled();
    expect(options.onRestored).toHaveBeenCalled();
    expect(options.setNotice).not.toHaveBeenCalled();
  });
  it("내 템플릿을 열면 레코드의 출처 bundle을 복원한다", async () => {
    takeTemplateStartPayload.mockReturnValue({ templateId: "basic", platform: "android", userTemplateId: "user-template:1", editMode: "user" });
    getUserTemplate.mockResolvedValue(userTemplateRecord(bundleA));
    const options = createOptions();
    renderHook(() => useEditorBootstrap(options as never));

    await waitFor(() => expect(options.onRestored).toHaveBeenCalledWith(expect.objectContaining({ activeUserTemplate: expect.objectContaining({ id: "user-template:1" }) })));
    expect(lastOrigin(options)).toBe(bundleA);
  });

  it("출처가 기록되지 않은 내 템플릿은 null이고 payload의 시스템 bundle로 채우지 않는다", async () => {
    takeTemplateStartPayload.mockReturnValue({ templateId: "basic", platform: "android", userTemplateId: "user-template:1", systemTemplateBundleId: bundleA, editMode: "user" });
    getUserTemplate.mockResolvedValue(userTemplateRecord());
    const options = createOptions();
    renderHook(() => useEditorBootstrap(options as never));

    await waitFor(() => expect(options.onRestored).toHaveBeenCalledWith(expect.objectContaining({ activeUserTemplate: expect.anything() })));
    expect(lastOrigin(options)).toBeNull();
  });

  it("다른 작업을 시작하면 이전 출처를 이어받지 않는다", async () => {
    takeTemplateStartPayload.mockReturnValue({ templateId: "basic", platform: "android", editMode: "user" });
    const options = createOptions();
    renderHook(() => useEditorBootstrap(options as never));

    await waitFor(() => expect(options.onAutosaveArmed).toHaveBeenCalled());
    expect(options.onRestored).toHaveBeenCalledWith(expect.objectContaining({ sourceSystemTemplateBundleId: null }));
    expect(lastOrigin(options)).toBeNull();
  });

  it("자동 저장을 이어하면 저장된 출처를 복원한다", async () => {
    takeTemplateStartPayload.mockReturnValue({ templateId: "basic", platform: "android", userTemplateId: "user-template:1", autosaveAction: "resume", editMode: "user" });
    readAutosaveDraft.mockResolvedValue(autosaveRecord(bundleA));
    const options = createOptions();
    renderHook(() => useEditorBootstrap(options as never));

    await waitFor(() => expect(options.onAutosaveRestored).toHaveBeenCalled());
    expect(lastOrigin(options)).toBe(bundleA);
  });

  it("출처 필드가 없는 기존 자동 저장은 null로 복원한다", async () => {
    takeTemplateStartPayload.mockReturnValue({ templateId: "basic", platform: "android", userTemplateId: "user-template:1", autosaveAction: "resume", editMode: "user" });
    readAutosaveDraft.mockResolvedValue(autosaveRecord());
    const options = createOptions();
    renderHook(() => useEditorBootstrap(options as never));

    await waitFor(() => expect(options.onAutosaveRestored).toHaveBeenCalled());
    expect(lastOrigin(options)).toBeNull();
  });

  it("로그인·충전 복구는 저장된 출처를 복원하고, 필드가 없으면 null이다", async () => {
    takeTemplateStartPayload.mockReturnValue(null);
    readRecoveryDraft.mockResolvedValue(recoveryRecord(bundleA));
    const withOrigin = createOptions();
    renderHook(() => useEditorBootstrap({ ...withOrigin, resumeToken: "token" } as never));
    await waitFor(() => expect(withOrigin.onRecoveryRestored).toHaveBeenCalled());
    expect(lastOrigin(withOrigin)).toBe(bundleA);

    readRecoveryDraft.mockResolvedValue(recoveryRecord());
    const withoutOrigin = createOptions();
    renderHook(() => useEditorBootstrap({ ...withoutOrigin, resumeToken: "token" } as never));
    await waitFor(() => expect(withoutOrigin.onRecoveryRestored).toHaveBeenCalled());
    expect(lastOrigin(withoutOrigin)).toBeNull();
  });
});
