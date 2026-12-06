import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * 시스템 템플릿 합침의 플래그·타임아웃·충돌 기록 (role 모델 3a 후속).
 * 합침은 `NEXT_PUBLIC_SYSTEM_TEMPLATE_SWITCH_ENABLED=1`(+ 읽기 플래그를 뜻하는 `seedRoleDraft`)일 때만 일어난다. 꺼짐이면 지금 열기와 변화가 없다.
 */
const takeTemplateStartPayload = vi.fn();
const getMetadata = vi.fn();
const getVariantMetadataByBundle = vi.fn();
const getFreshRoleViews = vi.fn();

vi.mock("@/components/project/editorSession", () => ({ persistEditorSession: vi.fn(), takeTemplateStartPayload: (...args: unknown[]) => takeTemplateStartPayload(...args) }));
vi.mock("@/lib/theme/project/autosaveDraft", () => ({ readAutosaveDraft: vi.fn(async () => null), clearAutosaveDraft: vi.fn(async () => undefined) }));
vi.mock("@/lib/theme/project/recoveryDraft", () => ({ readRecoveryDraft: vi.fn(async () => null), clearRecoveryDraft: vi.fn(async () => undefined) }));
vi.mock("@/lib/theme/userTemplates", () => ({ getUserTemplate: vi.fn() }));
vi.mock("@/lib/theme/project/catalogPreviewHydration", () => ({ hydrateCatalogPreviewUrls: vi.fn(async (uploads: unknown) => uploads) }));
vi.mock("@/lib/theme/systemTemplates", () => ({
  systemTemplateRepository: {
    getMetadata: (...args: unknown[]) => getMetadata(...args),
    getVariantMetadataByBundle: (...args: unknown[]) => getVariantMetadataByBundle(...args),
    getFreshRoleViews: (...args: unknown[]) => getFreshRoleViews(...args),
    get: vi.fn(),
  },
}));

import { useEditorBootstrap } from "@/components/project/hooks/useEditorBootstrap";
import type { ThemeDraft } from "@/lib/theme/project/draft";
import { createRoleDraftFromView } from "@/lib/theme/role/editorState";
import { roleToSlot, type CanonicalRole } from "@/lib/theme/role/registry";
import { systemVariantToThemeDraft } from "@/lib/theme/role/systemVariantMerge";
import type { RoleDraft } from "@/lib/theme/role/projection";
import type { SystemTemplateMetadataRecord } from "@/lib/theme/systemTemplates/types";
import type { ThemePlatform } from "@/lib/theme/types";

const slotId = (role: CanonicalRole, platform: ThemePlatform) => roleToSlot(role, platform)!.id;

function variant(platform: ThemePlatform, id: string, colors: Partial<Record<CanonicalRole, string>>, uploadRefs: SystemTemplateMetadataRecord["overrides"]["uploadRefs"] = {}): SystemTemplateMetadataRecord {
  return {
    id, bundleId: "bundle-1", title: "봄 템플릿", baseTemplateId: "basic", platform, status: "published", visibility: "public", pricingType: "free",
    tags: [], createdAt: 1, updatedAt: 2,
    overrides: {
      colors: Object.fromEntries(Object.entries(colors).map(([role, value]) => [slotId(role as CanonicalRole, platform), value])),
      uploads: {}, candidateSelections: {}, uploadRefs,
      bubbleEdits: { geometry: {}, markers: {}, insets: {}, stretch: {}, flipX: {}, designs: {} },
    },
  } as unknown as SystemTemplateMetadataRecord;
}

const androidVariant = () => variant("android", "v-android", { main_header_color: "#FF111111" });
const iosVariant = () => variant("ios", "v-ios", { tab_text_color: "#FF222222" });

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
const activeSystemTemplate = (options: Options) => options.setActiveSystemTemplate.mock.calls.at(-1)?.[0] as { roleMerge?: { variantIds: Record<string, string>; conflicts?: unknown[]; needsResize?: unknown[]; editorBaseline?: RoleDraft } } | null;

async function openAndroid(options: Options) {
  takeTemplateStartPayload.mockReturnValue({ templateId: "basic", platform: "android", systemTemplateId: "v-android", systemTemplateBundleId: "bundle-1", editMode: "user" });
  renderHook(() => useEditorBootstrap(options as never));
  await waitFor(() => expect(options.onAutosaveArmed).toHaveBeenCalled());
}

const ref = (id: string, storagePath: string, size?: number): never => ({
  id, fileName: `${id}.png`, mimeType: "image/png", size: 1, storagePath,
  ...(size ? { catalogMetadata: { fileName: `${id}.png`, mimeType: "image/png", size: 1, sourceScale: 1, width: size, height: size, pngSignatureVerified: true } } : {}),
}) as never;

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SYSTEM_TEMPLATE_SWITCH_ENABLED", "1");
  takeTemplateStartPayload.mockReset();
  getMetadata.mockReset().mockImplementation(async (id: string) => (id === "v-android" ? androidVariant() : null));
  getVariantMetadataByBundle.mockReset().mockImplementation(async () => iosVariant());
  getFreshRoleViews.mockReset().mockResolvedValue(null);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("시스템 템플릿 전환 플래그", () => {
  it("정본 읽기 플래그가 꺼지면 정본 조회를 하지 않는다", async () => {
    vi.stubEnv("NEXT_PUBLIC_ROLE_DRAFT_READ_ENABLED", "0");
    await openAndroid(createOptions());
    expect(getFreshRoleViews).not.toHaveBeenCalled();
  });
  it("정본 읽기 플래그가 켜지면 정본 뷰를 합친다", async () => {
    vi.stubEnv("NEXT_PUBLIC_ROLE_DRAFT_READ_ENABLED", "1");
    const android = systemVariantToThemeDraft(androidVariant(), {});
    const ios = systemVariantToThemeDraft(iosVariant(), {});
    ios.colors[slotId("tab_text_color", "ios")] = "#FFABCDEF";
    getFreshRoleViews.mockResolvedValue({ android, ios });
    const options = createOptions();
    await openAndroid(options);
    expect(getFreshRoleViews).toHaveBeenCalledWith("bundle-1");
    expect(seeded(options)!.colors.tab_text_color).toBe("#FFABCDEF");
  });
  it.each([["0"], [""], ["true"]])("플래그가 %j이면 합치지 않는다 — 반대 variant 조회·수화 없음, 뷰와 정본이 지금 열기와 같다", async (value) => {
    vi.stubEnv("NEXT_PUBLIC_SYSTEM_TEMPLATE_SWITCH_ENABLED", value);
    const options = createOptions();
    await openAndroid(options);
    expect(getVariantMetadataByBundle).not.toHaveBeenCalled();
    expect(options.hydratePreviewUploads).toHaveBeenCalledTimes(1);
    const view = systemVariantToThemeDraft(androidVariant(), {});
    expect(replaced(options)).toEqual(view);
    expect(seeded(options)).toEqual(createRoleDraftFromView(view, "android", "basic"));
    expect(activeSystemTemplate(options)?.roleMerge).toBeUndefined();
    expect(options.setInitialLoadState).toHaveBeenLastCalledWith({ status: "ready" });
  });

  it("플래그가 켜져 있으면 합친다(기준선)", async () => {
    const options = createOptions();
    await openAndroid(options);
    expect(getVariantMetadataByBundle).toHaveBeenCalledWith("bundle-1", "ios");
    expect(seeded(options)!.colors.tab_text_color).toBe("#FF222222");
    expect(activeSystemTemplate(options)?.roleMerge?.variantIds).toEqual({ android: "v-android", ios: "v-ios" });
  });

  it("쓰기 플래그가 켜지면 병합 상태의 독립된 기준선을 고정한다", async () => {
    vi.stubEnv("NEXT_PUBLIC_SYSTEM_ROLE_AUTHORITY_WRITE_ENABLED", "1");
    vi.stubEnv("NEXT_PUBLIC_ROLE_DRAFT_READ_ENABLED", "1");
    const options = createOptions();
    await openAndroid(options);
    const draft = seeded(options)!;
    const baseline = activeSystemTemplate(options)!.roleMerge!.editorBaseline!;
    expect(baseline).toEqual(draft);
    draft.colors.tab_text_color = "#FF000000";
    expect(baseline.colors.tab_text_color).toBe("#FF222222");
  });

  it("읽기 플래그가 꺼져 있으면(seedRoleDraft 없음) 전환 플래그가 켜져 있어도 합치지 않는다", async () => {
    const options = createOptions({ seedRoleDraft: undefined });
    await openAndroid(options);
    expect(getVariantMetadataByBundle).not.toHaveBeenCalled();
    expect(activeSystemTemplate(options)?.roleMerge).toBeUndefined();
  });
});

describe("반대 variant 조회 타임아웃", () => {
  it("조회가 끝나지 않으면 시간이 넘은 뒤 이 variant만 열고 편집기가 열린다", async () => {
    getVariantMetadataByBundle.mockReturnValue(new Promise(() => undefined));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const options = createOptions({ systemVariantTimeoutMs: 40 });
    await openAndroid(options);
    expect(warn).toHaveBeenCalled();
    expect(options.setInitialLoadState).toHaveBeenLastCalledWith({ status: "ready" });
    expect(activeSystemTemplate(options)?.roleMerge).toBeUndefined();
    const view = systemVariantToThemeDraft(androidVariant(), {});
    expect(replaced(options)).toEqual(view);
    expect(seeded(options)).toEqual(createRoleDraftFromView(view, "android", "basic"));
  });

  it("반대 variant 에셋 수화가 끝나지 않아도 마찬가지다", async () => {
    getVariantMetadataByBundle.mockResolvedValue(variant("ios", "v-ios", {}, { [slotId("chat_background", "ios")]: [ref("i", "i.png")] }));
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const hydratePreviewUploads = vi.fn()
      .mockResolvedValueOnce({}) // 활성 variant
      .mockReturnValueOnce(new Promise(() => undefined)); // 반대 variant
    const options = createOptions({ systemVariantTimeoutMs: 40, hydratePreviewUploads });
    await openAndroid(options);
    expect(hydratePreviewUploads).toHaveBeenCalledTimes(2);
    expect(activeSystemTemplate(options)?.roleMerge).toBeUndefined();
    expect(options.setInitialLoadState).toHaveBeenLastCalledWith({ status: "ready" });
  });

  it("시간 안에 끝나면 합친다", async () => {
    getVariantMetadataByBundle.mockImplementation(() => new Promise((resolve) => setTimeout(() => resolve(iosVariant()), 5)));
    const options = createOptions({ systemVariantTimeoutMs: 2_000 });
    await openAndroid(options);
    expect(activeSystemTemplate(options)?.roleMerge).toBeDefined();
  });

  it("조회가 오류로 끝나면 기존 단일 variant 열기로 폴백한다", async () => {
    getVariantMetadataByBundle.mockRejectedValue(new Error("network"));
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const options = createOptions();
    await openAndroid(options);
    expect(activeSystemTemplate(options)?.roleMerge).toBeUndefined();
    expect(options.setInitialLoadState).toHaveBeenLastCalledWith({ status: "ready" });
  });
});

describe("버려진 반대 값을 상태에 남긴다", () => {
  it("크기를 몰라 활성 이미지를 남긴 role이 roleMerge.conflicts에 기록된다", async () => {
    getMetadata.mockResolvedValue(variant("android", "v-android", {}, { [slotId("chat_background", "android")]: [ref("a", "a.png")] }));
    getVariantMetadataByBundle.mockResolvedValue(variant("ios", "v-ios", {}, { [slotId("chat_background", "ios")]: [ref("i", "i.png", 162)] }));
    const options = createOptions();
    await openAndroid(options);
    const merge = activeSystemTemplate(options)?.roleMerge;
    expect(merge?.conflicts).toEqual([{ role: "chat_background", bucket: "remoteUploadRefs", otherPlatform: "ios", reason: "unresolved-size" }]);
    expect(merge?.needsResize).toEqual([]);
  });

  it("정사각 크기가 달라 큰 쪽이 정본이면 needsResize에 기록되고 충돌은 없다", async () => {
    getMetadata.mockResolvedValue(variant("android", "v-android", {}, { [slotId("chat_background", "android")]: [ref("a", "a.png", 144)] }));
    getVariantMetadataByBundle.mockResolvedValue(variant("ios", "v-ios", {}, { [slotId("chat_background", "ios")]: [ref("i", "i.png", 162)] }));
    const options = createOptions();
    await openAndroid(options);
    const merge = activeSystemTemplate(options)?.roleMerge;
    expect(merge?.conflicts).toEqual([]);
    expect(merge?.needsResize).toEqual([{ role: "chat_background", canonical: { platform: "ios", width: 162, height: 162 }, target: { platform: "android", width: 144, height: 144 } }]);
    expect(seeded(options)!.remoteUploadRefs.chat_background?.[0]?.storagePath).toBe("i.png");
  });
});
