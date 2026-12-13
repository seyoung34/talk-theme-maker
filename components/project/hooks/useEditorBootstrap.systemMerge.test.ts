import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const takeTemplateStartPayload = vi.fn();
const readAutosaveDraft = vi.fn();
const readRecoveryDraft = vi.fn();
const saveSystem = vi.fn();
const getMetadata = vi.fn();
const getVariantMetadataByBundle = vi.fn();
const persistEditorSession = vi.fn();

vi.mock("@/components/project/editorSession", () => ({
  persistEditorSession: (...args: unknown[]) => persistEditorSession(...args),
  takeTemplateStartPayload: (...args: unknown[]) => takeTemplateStartPayload(...args),
}));
vi.mock("@/lib/theme/project/autosaveDraft", () => ({
  readAutosaveDraft: (...args: unknown[]) => readAutosaveDraft(...args),
  clearAutosaveDraft: vi.fn(async () => undefined),
}));
vi.mock("@/lib/theme/project/recoveryDraft", () => ({ readRecoveryDraft: (...args: unknown[]) => readRecoveryDraft(...args), clearRecoveryDraft: vi.fn(async () => undefined) }));
vi.mock("@/lib/analytics/ga4", () => ({ trackAnalyticsEvent: vi.fn() }));
vi.mock("@/lib/theme/userTemplates", () => ({ getUserTemplate: vi.fn() }));
vi.mock("@/lib/theme/project/catalogPreviewHydration", () => ({ hydrateCatalogPreviewUrls: vi.fn(async (uploads: unknown) => uploads) }));
vi.mock("@/lib/theme/systemTemplates", () => ({
  systemTemplateRepository: {
    getMetadata: (...args: unknown[]) => getMetadata(...args),
    getVariantMetadataByBundle: (...args: unknown[]) => getVariantMetadataByBundle(...args),
    get: vi.fn(),
    save: (...args: unknown[]) => saveSystem(...args),
  },
}));

import { useEditorBootstrap } from "@/components/project/hooks/useEditorBootstrap";
import { useTemplatePersistence } from "@/components/project/hooks/useTemplatePersistence";
import { createInitialThemeDraft, type ThemeDraft } from "@/lib/theme/project/draft";
import { createRoleDraftFromView } from "@/lib/theme/role/editorState";
import { buildRoleDraftFields } from "@/lib/theme/role/persistence";
import { liftDraftFromPlatform, type RoleDraft } from "@/lib/theme/role/projection";
import { roleToSlot, type CanonicalRole } from "@/lib/theme/role/registry";
import * as systemMerge from "@/lib/theme/role/systemVariantMerge";
import { systemVariantToThemeDraft } from "@/lib/theme/role/systemVariantMerge";
import type { SystemTemplateMetadataRecord } from "@/lib/theme/systemTemplates/types";
import type { ThemePlatform } from "@/lib/theme/types";

const slotId = (role: CanonicalRole, platform: ThemePlatform) => roleToSlot(role, platform)!.id;

/** 공통 role: main_title_color. Android 전용: main_header_color. iOS 전용: tab_text_color. */
function variant(platform: ThemePlatform, id: string, colors: Partial<Record<CanonicalRole, string>>, overrides: Partial<SystemTemplateMetadataRecord> = {}): SystemTemplateMetadataRecord {
  return {
    id, bundleId: "bundle-1", title: "봄 템플릿", baseTemplateId: "basic", platform, status: "published", visibility: "public", pricingType: "free",
    tags: [], createdAt: 1, updatedAt: 2,
    overrides: {
      colors: Object.fromEntries(Object.entries(colors).map(([role, value]) => [slotId(role as CanonicalRole, platform), value])),
      uploads: {}, candidateSelections: {}, uploadRefs: {},
      bubbleEdits: { geometry: {}, markers: {}, insets: {}, stretch: {}, flipX: {}, designs: {} },
    },
    ...overrides,
  } as unknown as SystemTemplateMetadataRecord;
}

const androidVariant = () => variant("android", "v-android", { main_title_color: "#FF0000AA", main_header_color: "#FF111111" });
const iosVariant = () => variant("ios", "v-ios", { main_title_color: "#FF0000BB", tab_text_color: "#FF222222" });

function createOptions(overrides: Record<string, unknown> = {}) {
  return {
    hydratePreviewUploads: vi.fn(async () => ({})),
    mode: "user" as const,
    onRecoveryRestored: vi.fn(),
    requestAutosaveDecision: vi.fn(async () => "discard" as const),
    onAutosaveArmed: vi.fn(),
    onAutosaveRestored: vi.fn(),
    resumeToken: null as string | null,
    setActiveGroup: vi.fn(), setActiveSection: vi.fn(), setActiveSystemTemplate: vi.fn(), setActiveUserTemplate: vi.fn(),
    setInitialLoadState: vi.fn(), setNotice: vi.fn(), setPlatform: vi.fn(), setSelectedSlotId: vi.fn(),
    setSystemCreditCost: vi.fn(), setSystemDescription: vi.fn(), setSystemPriceAmount: vi.fn(), setSystemPricingType: vi.fn(),
    setSystemStatus: vi.fn(), setSystemTags: vi.fn(), setSystemTemplateBundleId: vi.fn(), setSourceSystemTemplateBundleId: vi.fn(),
    setSystemTitle: vi.fn(), setSystemVisibility: vi.fn(), setTemplateId: vi.fn(),
    replaceDraft: vi.fn(), seedRoleDraft: vi.fn(), skipDefaultSelectionReset: vi.fn(),
    ...overrides,
  };
}
type Options = ReturnType<typeof createOptions>;

const seeded = (options: Options) => options.seedRoleDraft.mock.calls.at(-1)?.[0] as RoleDraft | undefined;
const replaced = (options: Options) => options.replaceDraft.mock.calls.at(-1)?.[0] as ThemeDraft;
const activeSystemTemplate = (options: Options) => options.setActiveSystemTemplate.mock.calls.at(-1)?.[0] as { roleMerge?: { variantIds: Record<string, string> } } | null;

async function open(platform: ThemePlatform, options: Options) {
  takeTemplateStartPayload.mockReturnValue({ templateId: "basic", platform, systemTemplateId: platform === "android" ? "v-android" : "v-ios", systemTemplateBundleId: "bundle-1", editMode: "user" });
  renderHook(() => useEditorBootstrap(options as never));
  await waitFor(() => expect(options.onAutosaveArmed).toHaveBeenCalled());
}

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SYSTEM_TEMPLATE_SWITCH_ENABLED", "1");
  takeTemplateStartPayload.mockReset();
  readAutosaveDraft.mockReset().mockResolvedValue(null);
  readRecoveryDraft.mockReset().mockResolvedValue(null);
  saveSystem.mockReset().mockResolvedValue({ ...androidVariant(), baseTemplateId: "basic", platform: "android" });
  getMetadata.mockReset().mockImplementation(async (id: string) => (id === "v-android" ? androidVariant() : id === "v-ios" ? iosVariant() : null));
  getVariantMetadataByBundle.mockReset().mockImplementation(async (_bundle: string, platform: ThemePlatform) => (platform === "android" ? androidVariant() : iosVariant()));
  persistEditorSession.mockReset();
});
afterEach(() => vi.unstubAllEnvs());

describe("useEditorBootstrap: 시스템 템플릿을 role 단위로 열기 (읽기 플래그 켬)", () => {
  it("shows a warning when merged metadata needs attention", async () => {
    const realMerge = systemMerge.mergeSystemVariantViews;
    const spy = vi.spyOn(systemMerge, "mergeSystemVariantViews").mockImplementation((...args) => ({
      ...realMerge(...args),
      conflicts: [{}] as never,
      needsResize: [{}, {}] as never,
    }));
    try {
      const options = createOptions();
      await open("android", options);
      expect(options.setNotice).toHaveBeenLastCalledWith({ tone: "warning", message: "이미지 충돌 1건: 현재 플랫폼 기준으로 적용했어요. 크기 조정이 필요한 이미지 2건을 확인해 주세요." });
    } finally {
      spy.mockRestore();
    }
  });

  it("Android variant를 열면 같은 bundle의 iOS variant를 읽어 합치고, iOS 전용 값은 숨겨진 채 보존된다", async () => {
    const onProjectNameRestore = vi.fn();
    const options = createOptions({ onProjectNameRestore });
    await open("android", options);
    expect(onProjectNameRestore).toHaveBeenCalledWith(null);

    expect(getVariantMetadataByBundle).toHaveBeenCalledWith("bundle-1", "ios");
    const roleDraft = seeded(options)!;
    expect(roleDraft.colors).toMatchObject({ main_header_color: "#FF111111", tab_text_color: "#FF222222", main_title_color: "#FF0000AA" });
    // 충돌: 활성(Android) 값이 정본, iOS 값은 shadow.
    expect(roleDraft.shadow?.main_title_color).toEqual({ role: "main_title_color", value: "#FF0000BB" });
    // 뷰는 Android 슬롯만 가진다.
    const view = replaced(options);
    expect(view.colors[slotId("main_header_color", "android")]).toBe("#FF111111");
    expect(Object.values(view.colors)).not.toContain("#FF222222");
    // 전환 허용 표시와, 합친 variant ID(플랫폼별).
    expect(activeSystemTemplate(options)?.roleMerge).toEqual({ variantIds: { android: "v-android", ios: "v-ios" }, conflicts: [], needsResize: [] });
    expect(options.hydratePreviewUploads).toHaveBeenCalledTimes(2);
  });

  it("활성 variant에 없고 반대 variant에만 있는 공통 role 값이 편집 뷰(활성 플랫폼 슬롯)에 채워진다", async () => {
    // main_description_color: 양쪽에 슬롯이 있는 공통 색 role. iOS variant에만 값이 있다.
    expect(roleToSlot("main_description_color", "android")).toBeDefined();
    expect(roleToSlot("main_description_color", "ios")).toBeDefined();
    getVariantMetadataByBundle.mockResolvedValue(variant("ios", "v-ios", { main_description_color: "#FF445566" }));
    const options = createOptions();
    await open("android", options);
    expect(seeded(options)!.colors.main_description_color).toBe("#FF445566");
    expect(replaced(options).colors[slotId("main_description_color", "android")]).toBe("#FF445566");
  });

  it("iOS variant를 열면 iOS가 활성이라 충돌에서 iOS 값이 정본이고 Android variant를 읽는다", async () => {
    const options = createOptions();
    await open("ios", options);
    expect(getVariantMetadataByBundle).toHaveBeenCalledWith("bundle-1", "android");
    const roleDraft = seeded(options)!;
    expect(roleDraft.colors.main_title_color).toBe("#FF0000BB");
    expect(roleDraft.shadow?.main_title_color).toEqual({ role: "main_title_color", value: "#FF0000AA" });
    expect(roleDraft.colors.main_header_color).toBe("#FF111111");
    expect(activeSystemTemplate(options)?.roleMerge?.variantIds).toEqual({ android: "v-android", ios: "v-ios" });
  });

  it("읽기 플래그가 꺼져 있으면(seedRoleDraft 없음) 반대 variant를 조회하지 않고 이전과 같은 뷰를 쓴다", async () => {
    const options = createOptions({ seedRoleDraft: undefined });
    await open("android", options);
    expect(getVariantMetadataByBundle).not.toHaveBeenCalled();
    expect(options.hydratePreviewUploads).toHaveBeenCalledTimes(1);
    expect(activeSystemTemplate(options)?.roleMerge).toBeUndefined();
    expect(replaced(options)).toEqual(systemVariantToThemeDraft(androidVariant(), {}));
  });

  it("반대 variant가 없으면 이 variant만 올린다(합침 표시 없음, 반대 role은 비어 있다)", async () => {
    getVariantMetadataByBundle.mockResolvedValue(null);
    const options = createOptions();
    await open("android", options);
    expect(activeSystemTemplate(options)?.roleMerge).toBeUndefined();
    const view = systemVariantToThemeDraft(androidVariant(), {});
    expect(seeded(options)).toEqual(createRoleDraftFromView(view, "android", "basic"));
    expect(seeded(options)!.colors.tab_text_color).toBeUndefined();
    expect(replaced(options)).toEqual(view);
  });

  it("반대 variant 조회가 실패해도 편집기는 열리고 합침 표시는 없다", async () => {
    getVariantMetadataByBundle.mockRejectedValue(new Error("network"));
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const options = createOptions();
    await open("android", options);
    expect(options.setInitialLoadState).toHaveBeenLastCalledWith({ status: "ready" });
    expect(activeSystemTemplate(options)?.roleMerge).toBeUndefined();
    expect(seeded(options)!.colors.tab_text_color).toBeUndefined();
  });

  it("기반 템플릿이 서로 다르면 합치지 않는다", async () => {
    getVariantMetadataByBundle.mockResolvedValue(variant("ios", "v-ios", { tab_text_color: "#FF222222" }, { baseTemplateId: "dark" as never }));
    const options = createOptions();
    await open("android", options);
    expect(activeSystemTemplate(options)?.roleMerge).toBeUndefined();
    expect(seeded(options)!.colors.tab_text_color).toBeUndefined();
  });

  // 무한 대기 회귀 방지: 반대 variant 조회·수화가 영영 끝나지 않아도 편집기는 열리고 이 variant만 연다(`systemVariantTimeoutMs`로 시간을 줄여 시험한다).
  describe("반대 variant 조회·수화가 끝나지 않으면 시간 초과 뒤 단일 variant로 연다", () => {
    const expectSingleVariantFallback = (options: Options) => {
      expect(options.setInitialLoadState).toHaveBeenLastCalledWith({ status: "ready" });
      expect(activeSystemTemplate(options)?.roleMerge).toBeUndefined();
      const view = systemVariantToThemeDraft(androidVariant(), {});
      expect(replaced(options)).toEqual(view);
      expect(seeded(options)).toEqual(createRoleDraftFromView(view, "android", "basic"));
      expect(seeded(options)!.colors.tab_text_color).toBeUndefined();
    };

    it("조회가 끝나지 않는다", async () => {
      getVariantMetadataByBundle.mockReturnValue(new Promise(() => undefined));
      const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
      const options = createOptions({ systemVariantTimeoutMs: 40 });
      await open("android", options);
      expect(getVariantMetadataByBundle).toHaveBeenCalledWith("bundle-1", "ios");
      expect(warn).toHaveBeenCalled();
      expectSingleVariantFallback(options);
    });

    it("반대 variant 에셋 수화가 끝나지 않는다", async () => {
      getVariantMetadataByBundle.mockResolvedValue(iosVariant());
      vi.spyOn(console, "warn").mockImplementation(() => undefined);
      const hydratePreviewUploads = vi.fn()
        .mockResolvedValueOnce({}) // 활성 variant
        .mockReturnValueOnce(new Promise(() => undefined)); // 반대 variant
      const options = createOptions({ systemVariantTimeoutMs: 40, hydratePreviewUploads });
      await open("android", options);
      expect(hydratePreviewUploads).toHaveBeenCalledTimes(2);
      expectSingleVariantFallback(options);
    });

    it("시간 안에 끝나면 합치고, 시간 초과 경고도 없다", async () => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
      warn.mockClear(); // 앞 테스트의 스파이가 복원되지 않아 호출 기록이 이어진다.
      const options = createOptions({ systemVariantTimeoutMs: 2_000 });
      await open("android", options);
      expect(activeSystemTemplate(options)?.roleMerge).toBeDefined();
      expect(warn).not.toHaveBeenCalled();
    });
  });

  it("서버에서 읽은 두 variant 행은 합치는 동안 바뀌지 않는다", async () => {
    const android = androidVariant();
    const ios = iosVariant();
    getMetadata.mockResolvedValue(android);
    getVariantMetadataByBundle.mockResolvedValue(ios);
    const before = JSON.stringify([android, ios]);
    const options = createOptions();
    await open("android", options);
    expect(activeSystemTemplate(options)?.roleMerge).toBeDefined();
    expect(JSON.stringify([android, ios])).toBe(before);
  });
});

describe("useEditorBootstrap: 합쳐 연 시스템 템플릿의 자동 저장 복원", () => {
  it("관리자 모드에서는 자동 저장 초안을 읽거나 복원하지 않는다", async () => {
    takeTemplateStartPayload.mockReturnValue(null);
    const options = createOptions({ mode: "admin" });
    renderHook(() => useEditorBootstrap(options as never));
    await waitFor(() => expect(options.setInitialLoadState).toHaveBeenLastCalledWith({ status: "ready" }));
    expect(readAutosaveDraft).not.toHaveBeenCalled();
    expect(options.onAutosaveRestored).not.toHaveBeenCalled();
  });

  it.each(["autosave", "recovery"])("%s 복원 시 저장된 기준선을 제거하고 이전 저장 경로를 쓴다", async (kind) => {
    vi.stubEnv("NEXT_PUBLIC_SYSTEM_ROLE_AUTHORITY_WRITE_ENABLED", "1");
    vi.stubEnv("NEXT_PUBLIC_ROLE_DRAFT_READ_ENABLED", "1");
    const draft = createInitialThemeDraft("android", "basic");
    const roleDraft = liftDraftFromPlatform(draft, "android").draft;
    const template = { id: "v-android", bundleId: "bundle-1", title: "봄", tags: [], status: "published", visibility: "public", pricingType: "free", createdAt: 1, roleMerge: { variantIds: { android: "v-android", ios: "v-ios" }, editorBaseline: roleDraft } };
    const fields = buildRoleDraftFields(draft, "android", roleDraft);
    const mode = kind === "autosave" ? "user" : "admin";
    if (kind === "autosave") {
      takeTemplateStartPayload.mockReturnValue({ templateId: "basic", platform: "android", autosaveAction: "resume", editMode: "user" });
      readAutosaveDraft.mockResolvedValue({ id: "editor-autosave:user", version: 1, mode: "user", createdAt: 1, updatedAt: 2, expiresAt: 9999999999999, source: { templateId: "basic", platform: "android", activeSystemTemplate: template }, editor: { activeSection: "main", activeGroup: "background" }, draft, ...fields });
    } else {
      takeTemplateStartPayload.mockReturnValue(null);
      readRecoveryDraft.mockResolvedValue({ id: "editor-recovery:admin", version: 1, createdAt: 1, updatedAt: 2, expiresAt: 9999999999999, resume: { reason: "login_required", token: "token", reopenExportDialog: true }, editor: { mode: "admin", templateId: "basic", platform: "android", activeSection: "main", activeGroup: "background", activeSystemTemplate: template }, exportOptions: { exportMode: "apk", name: "테마" }, draft, ...fields });
    }
    const options = createOptions({ mode, resumeToken: kind === "recovery" ? "token" : null });
    renderHook(() => useEditorBootstrap(options as never));
    await waitFor(() => expect(kind === "autosave" ? options.onAutosaveRestored : options.onRecoveryRestored).toHaveBeenCalled());
    const restored = options.setActiveSystemTemplate.mock.lastCall?.[0];
    expect(restored.roleMerge.editorBaseline).toBeUndefined();
    expect(restored.roleMerge.variantIds).toEqual(template.roleMerge.variantIds);
    const persistence = renderHook(() => useTemplatePersistence({ ...options, activeSystemTemplate: restored, activeUserTemplate: null, bubbleGeometry: {}, bubbleInsets: {}, bubbleMarkers: {}, bubbleStretch: {}, bubbleFlipX: {}, bubbleDesigns: {}, bubbleDecorationSources: {}, candidateSelections: {}, colors: {}, ensureSystemTemplateUploadsHydrated: async () => ({}), getRoleDraft: () => roleDraft, isAdminMode: true, platform: "android", saveMode: "overwrite", saveName: "", setSaveDialogOpen: vi.fn(), setSystemSaveDialogOpen: vi.fn(), sourceSystemTemplateBundleId: null, systemCreditCost: "", systemDescription: "", systemPriceAmount: "", systemPricingType: "free", systemStatus: "draft", systemTags: "", systemTemplateBundleId: "bundle-1", systemTitle: "봄", systemVisibility: "private", templateId: "basic" } as never));
    await act(async () => { await persistence.result.current.saveSystemTemplate(); });
    expect(saveSystem).toHaveBeenCalledOnce();
    expect(saveSystem.mock.lastCall?.[0]).not.toHaveProperty("editorRoleDraft");
    expect(saveSystem.mock.lastCall?.[0]).not.toHaveProperty("editorBaseline");
  });
  it("합침 표시와 variant ID가 복원되고, 세션에는 현재 플랫폼의 variant ID를 남긴다", async () => {
    takeTemplateStartPayload.mockReturnValue({ templateId: "basic", platform: "ios", autosaveAction: "resume", editMode: "user" });
    const draft = createInitialThemeDraft("ios", "basic");
    const base = liftDraftFromPlatform(draft, "ios").draft;
    const roleMerge = { variantIds: { android: "v-android", ios: "v-ios" } };
    readAutosaveDraft.mockResolvedValue({
      id: "editor-autosave:user", version: 1, mode: "user", createdAt: 1, updatedAt: 2, expiresAt: 9999999999999,
      source: {
        templateId: "basic", platform: "ios", templateName: "x", systemTemplateBundleId: "bundle-1",
        // 열 때는 Android variant였고 iOS로 전환한 뒤 저장한 상태.
        activeSystemTemplate: { id: "v-android", bundleId: "bundle-1", title: "봄", tags: [], status: "published", visibility: "public", pricingType: "free", createdAt: 1, roleMerge },
      },
      editor: { activeSection: "main", activeGroup: "background" },
      draft, ...buildRoleDraftFields(draft, "ios", base),
    });
    const options = createOptions();
    renderHook(() => useEditorBootstrap(options as never));
    await waitFor(() => expect(options.onAutosaveRestored).toHaveBeenCalled());
    expect(activeSystemTemplate(options)?.roleMerge).toEqual(roleMerge);
    expect(persistEditorSession).toHaveBeenCalledWith("user", expect.objectContaining({ platform: "ios", systemTemplateId: "v-ios" }));
    expect(getVariantMetadataByBundle).not.toHaveBeenCalled();
  });
});

it("resets an inline name override when restoring a recovery template", async () => {
  const onProjectNameRestore = vi.fn();
  const options = createOptions({ resumeToken: "recovery", onProjectNameRestore });
  readRecoveryDraft.mockResolvedValue({
    editor: { templateId: "basic", platform: "android", activeSection: "main", activeGroup: "background", activeUserTemplate: { id: "saved", name: "복구 이름", createdAt: 1 } },
    draft: createInitialThemeDraft("android", "basic"),
    exportOptions: { exportMode: "project", name: "복구 이름" },
  });
  renderHook(() => useEditorBootstrap(options as never));
  await waitFor(() => expect(options.onRecoveryRestored).toHaveBeenCalled());
  expect(onProjectNameRestore).toHaveBeenCalledWith(null);
  expect(options.setActiveUserTemplate).toHaveBeenCalledWith(expect.objectContaining({ name: "복구 이름" }));
});
