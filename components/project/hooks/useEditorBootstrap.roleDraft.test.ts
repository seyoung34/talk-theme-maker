// @vitest-environment happy-dom
import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const takeTemplateStartPayload = vi.fn();
const readAutosaveDraft = vi.fn();
const getUserTemplate = vi.fn();
const readRecoveryDraft = vi.fn();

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

import type { EditorRestoredState } from "@/components/project/editorTypes";
import { useEditorBootstrap } from "@/components/project/hooks/useEditorBootstrap";
import { createInitialThemeDraft, type ThemeDraft } from "@/lib/theme/project/draft";
import { buildRoleDraftFields } from "@/lib/theme/role/persistence";
import { createRoleDraftFromView } from "@/lib/theme/role/editorState";
import { liftDraftFromPlatform, type RoleDraft } from "@/lib/theme/role/projection";
import { roleToSlot, rolesVisibleOn } from "@/lib/theme/role/registry";
import { getThemeSlots } from "@/lib/theme/templates";

/** 반대 플랫폼(iOS)에만 있는 role. Android가 활성이면 숨겨진다. */
const iosOnlyColorRole = [...rolesVisibleOn("ios")].find((role) => !rolesVisibleOn("android").has(role) && roleToSlot(role, "ios")!.kind === "color")!;

function createOptions() {
  return {
    hydratePreviewUploads: vi.fn(async () => ({})),
    mode: "user" as const,
    onRecoveryRestored: vi.fn(),
    requestAutosaveDecision: vi.fn(async () => "replace" as const),
    onAutosaveArmed: vi.fn(),
    onAutosaveRestored: vi.fn(),
    resumeToken: null as string | null,
    onRestored: vi.fn(),
    setInitialLoadState: vi.fn(), setNotice: vi.fn(),
    roleDraftEnabled: true,
  };
}

/** Android 활성 레코드 + 숨겨진 iOS 전용 색을 가진 정본. */
function androidRecordFields() {
  const draft = createInitialThemeDraft("android", "basic");
  const base: RoleDraft = liftDraftFromPlatform(draft, "android").draft;
  base.colors[iosOnlyColorRole] = "#FF123456";
  return { draft, ...buildRoleDraftFields(draft, "android", base) };
}

const lastRestored = (options: ReturnType<typeof createOptions>) => options.onRestored.mock.calls.at(-1)?.[0] as EditorRestoredState;
const seededRoleDraft = (options: ReturnType<typeof createOptions>) => lastRestored(options).roleDraft as RoleDraft | undefined;
const replacedDraft = (options: ReturnType<typeof createOptions>) => lastRestored(options).draft as ThemeDraft;

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_ROLE_DRAFT_READ_ENABLED", "1");
  takeTemplateStartPayload.mockReset();
  readAutosaveDraft.mockReset().mockResolvedValue(null);
  getUserTemplate.mockReset();
  readRecoveryDraft.mockReset().mockResolvedValue(null);
});
afterEach(() => vi.unstubAllEnvs());

describe("useEditorBootstrap: 정본(RoleDraft) 불러오기 (읽기 플래그 켬)", () => {
  it("새 프로젝트는 시작 초안에서 정본을 새로 만든다 — 반대 플랫폼 role 값은 비어 있다", async () => {
    takeTemplateStartPayload.mockReturnValue({ templateId: "basic", platform: "android", editMode: "user" });
    const options = createOptions();
    renderHook(() => useEditorBootstrap(options as never));
    await waitFor(() => expect(options.onAutosaveArmed).toHaveBeenCalled());
    const roleDraft = seededRoleDraft(options)!;
    expect(roleDraft.schema).toBe(2);
    expect(roleDraft.colors).toEqual({});
    expect(Object.keys(roleDraft.selections).length).toBeGreaterThan(0);
  });

  it("iOS로 새 프로젝트를 시작하면 seed도 iOS 기준 시작 선택으로 만들어지고 뷰는 iOS 슬롯 키다", async () => {
    takeTemplateStartPayload.mockReturnValue({ templateId: "basic", platform: "ios", editMode: "user" });
    const options = createOptions();
    renderHook(() => useEditorBootstrap(options as never));
    await waitFor(() => expect(options.onAutosaveArmed).toHaveBeenCalled());

    const view = replacedDraft(options);
    const iosSlotIds = new Set(getThemeSlots("ios").map((slot) => slot.id));
    expect(Object.keys(view.candidateSelections).length).toBeGreaterThan(0);
    expect(Object.keys(view.candidateSelections).every((id) => iosSlotIds.has(id))).toBe(true);
    expect(lastRestored(options).platform).toBe("ios");

    // Seed selections match the iOS view, including shared automatic roles.
    const expected = createRoleDraftFromView(createInitialThemeDraft("ios", "basic"), "ios", "basic");
    const seeded = seededRoleDraft(options)!;
    expect(expected.selections.notification_background_color).toBe("auto-color:main-palette-v2");
    expect(seeded.selections).toEqual(expected.selections);
    expect(seeded).toEqual(expected);
  });

  it("내 템플릿을 열면 레코드의 정본(숨겨진 role 포함)을 심고, 뷰에는 활성 플랫폼 슬롯만 들어간다", async () => {
    takeTemplateStartPayload.mockReturnValue({ templateId: "basic", platform: "android", userTemplateId: "user-template:1", editMode: "user" });
    const fields = androidRecordFields();
    getUserTemplate.mockResolvedValue({
      id: "user-template:1", name: "내 템플릿", templateId: "basic", platform: "android", createdAt: 1, updatedAt: 2,
      colors: fields.draft.colors, uploads: fields.draft.uploads, candidateSelections: fields.draft.candidateSelections,
      bubbleEdits: { geometry: {}, markers: {}, insets: {}, stretch: {}, flipX: {} }, bubbleDesigns: {}, bubbleDecorationSources: {},
      schema: fields.schema, roleDraft: fields.roleDraft, mirrorSig: fields.mirrorSig,
    });
    const options = createOptions();
    renderHook(() => useEditorBootstrap(options as never));
    await waitFor(() => expect(options.onRestored).toHaveBeenCalledWith(expect.objectContaining({ activeUserTemplate: expect.anything() })));
    expect(seededRoleDraft(options)?.colors[iosOnlyColorRole]).toBe("#FF123456");
    const iosSlot = roleToSlot(iosOnlyColorRole, "ios")!;
    expect(Object.keys(replacedDraft(options).colors)).not.toContain(iosSlot.id);
  });

  it("다크 내 템플릿은 themeMode를 뷰에도 넣는다(자동 배색이 다크 규칙을 유지한다)", async () => {
    takeTemplateStartPayload.mockReturnValue({ templateId: "basic", platform: "android", userTemplateId: "user-template:1", editMode: "user" });
    const draft = { ...createInitialThemeDraft("android", "basic"), themeMode: "dark" as const };
    const fields = { draft, ...buildRoleDraftFields(draft, "android") };
    getUserTemplate.mockResolvedValue({
      id: "user-template:1", name: "다크", templateId: "basic", platform: "android", createdAt: 1, updatedAt: 2,
      colors: draft.colors, uploads: draft.uploads, candidateSelections: draft.candidateSelections,
      bubbleEdits: { geometry: {}, markers: {}, insets: {}, stretch: {}, flipX: {} }, bubbleDesigns: {}, bubbleDecorationSources: {},
      schema: fields.schema, roleDraft: fields.roleDraft, mirrorSig: fields.mirrorSig,
    });
    const options = createOptions();
    renderHook(() => useEditorBootstrap(options as never));
    await waitFor(() => expect(options.onRestored).toHaveBeenCalledWith(expect.objectContaining({ activeUserTemplate: expect.anything() })));
    expect(replacedDraft(options).themeMode).toBe("dark");
  });

  it("자동 저장을 이어하면 정본을 심는다", async () => {
    takeTemplateStartPayload.mockReturnValue({ templateId: "basic", platform: "android", autosaveAction: "resume", editMode: "user" });
    const fields = androidRecordFields();
    readAutosaveDraft.mockResolvedValue({
      id: "editor-autosave:user", version: 1, mode: "user", createdAt: 1, updatedAt: 2, expiresAt: 9999999999999,
      source: { templateId: "basic", platform: "android", templateName: "x" }, editor: { activeSection: "main", activeGroup: "background" },
      ...fields,
    });
    const options = createOptions();
    renderHook(() => useEditorBootstrap(options as never));
    await waitFor(() => expect(options.onAutosaveRestored).toHaveBeenCalled());
    expect(seededRoleDraft(options)?.colors[iosOnlyColorRole]).toBe("#FF123456");
  });

  it("로그인·충전 복구도 정본을 심는다", async () => {
    takeTemplateStartPayload.mockReturnValue(null);
    const fields = androidRecordFields();
    readRecoveryDraft.mockResolvedValue({
      id: "editor-recovery:user", version: 1, createdAt: 1, updatedAt: 2, expiresAt: 9999999999999,
      resume: { reason: "login_required", token: "token", reopenExportDialog: true },
      editor: { mode: "user", templateId: "basic", platform: "android", activeSection: "main", activeGroup: "background" },
      exportOptions: { exportMode: "apk", name: "테마" },
      ...fields,
    });
    const options = createOptions();
    options.resumeToken = "token";
    renderHook(() => useEditorBootstrap(options as never));
    await waitFor(() => expect(options.onRecoveryRestored).toHaveBeenCalled());
    expect(seededRoleDraft(options)?.colors[iosOnlyColorRole]).toBe("#FF123456");
  });

  it("정본이 없는 구버전 레코드는 최상위에서 올려 심는다(반대 플랫폼 값은 비어 있다)", async () => {
    takeTemplateStartPayload.mockReturnValue({ templateId: "basic", platform: "android", autosaveAction: "resume", editMode: "user" });
    readAutosaveDraft.mockResolvedValue({
      id: "editor-autosave:user", version: 1, mode: "user", createdAt: 1, updatedAt: 2, expiresAt: 9999999999999,
      source: { templateId: "basic", platform: "android", templateName: "x" }, editor: { activeSection: "main", activeGroup: "background" },
      draft: createInitialThemeDraft("android", "basic"),
    });
    const options = createOptions();
    renderHook(() => useEditorBootstrap(options as never));
    await waitFor(() => expect(options.onAutosaveRestored).toHaveBeenCalled());
    expect(seededRoleDraft(options)?.colors[iosOnlyColorRole]).toBeUndefined();
  });

  it("roleDraftEnabled가 꺼져 있으면(플래그 꺼짐) 지금과 같이 정본 없이 뷰만 바꾼다", async () => {
    vi.stubEnv("NEXT_PUBLIC_ROLE_DRAFT_READ_ENABLED", "0");
    takeTemplateStartPayload.mockReturnValue({ templateId: "basic", platform: "android", editMode: "user" });
    const options = createOptions();
    const withoutRoleDraft = { ...options, roleDraftEnabled: false };
    renderHook(() => useEditorBootstrap(withoutRoleDraft as never));
    await waitFor(() => expect(options.onAutosaveArmed).toHaveBeenCalled());
    expect(options.onRestored).toHaveBeenCalled();
    expect(options.onRestored.mock.calls.every(([state]) => !("roleDraft" in state))).toBe(true);
  });
});
