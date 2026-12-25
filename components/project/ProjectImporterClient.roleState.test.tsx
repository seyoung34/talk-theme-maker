import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * `ProjectImporterClient`의 role 모델 배선(2b-2a)을 컴포넌트 수준에서 검증한다.
 *
 * 부트스트랩·내보내기·자동 색상·관리자 에셋 훅과 무거운 화면 조각은 스텁으로 바꾸고, 초안 reducer·정본 훅·자동 저장·
 * 내 템플릿 저장·"기본 템플릿으로 시작" 같은 **실제 편집기 배선**은 그대로 돌린다.
 * 스텁이 붙잡은 props(`quickEditProps`)로 화면 핸들러를 호출하고, `window.__editorDebug`로 정본을 읽는다.
 */

type SlotLike = { id: string; role: string; kind: string; section: string };
type QuickEditProps = {
  colors: Record<string, string>;
  uploads: Record<string, Array<{ id: string }> | undefined>;
  selections: Record<string, string | undefined>;
  onColorChange: (slot: SlotLike, value: string) => void;
  onSelectAdminAsset: (slot: SlotLike, asset: unknown) => void;
  onCopyBubbleToPair: (slot: SlotLike) => void;
  onOpenBubbleBuilder: () => void;
};
type PreviewProps = { onSelectSlot: (slotId: string) => void };
const harness = vi.hoisted(() => ({
  bootstrap: undefined as undefined | Record<string, (...args: never[]) => unknown>,
  quickEditProps: undefined as unknown,
  previewProps: undefined as unknown,
  bubbleDialogProps: undefined as unknown,
}));
const quickProps = () => harness.quickEditProps as QuickEditProps;
const previewProps = () => harness.previewProps as PreviewProps;

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("next/link", () => ({ default: ({ children, href, ...rest }: { children: ReactNode; href: string }) => <a href={href} {...rest}>{children}</a> }));
vi.mock("@/lib/analytics/ga4", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/analytics/ga4")>()), trackAnalyticsEvent: vi.fn() }));
const adminAssetToFile = vi.hoisted(() => vi.fn());
vi.mock("@/lib/theme/adminAssets", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/theme/adminAssets")>()), adminAssetToFile }));
vi.mock("@/components/project/hooks/useSingleEditorTab", () => ({ useSingleEditorTab: () => "acquired" }));
vi.mock("@/components/project/hooks/useViewportMode", () => ({ useViewportMode: () => "desktop" }));
vi.mock("@/components/project/hooks/useUnsavedChangesWarning", () => ({ useUnsavedChangesWarning: () => undefined }));
vi.mock("@/components/project/hooks/useEditorBootstrap", () => ({
  useEditorBootstrap: (options: Record<string, (...args: never[]) => unknown>) => { harness.bootstrap = options; },
}));
vi.mock("@/components/project/hooks/useProjectAssetUploads", () => ({
  useProjectAssetUploads: () => ({ adminAssetCursor: null, adminAssetsWithPreview: [], isLoadingAdminAssets: false, loadMoreAdminAssets: vi.fn() }),
}));
vi.mock("@/components/project/hooks/useProjectAutoColors", () => ({
  useProjectAutoColors: () => ({
    activeImageColorPalette: undefined, bubbleImageColorPaletteError: undefined, bubblePalettePending: false, chatImageColorPaletteError: undefined,
    chatPalettePending: false, contrastWarnings: {}, imageColorPaletteError: undefined, mainBackgroundFile: undefined, mainColorRecommendations: {},
    mainPalettePending: false, passcodeImageColorPaletteError: undefined, passcodePalettePending: false,
  }),
}));
vi.mock("@/components/project/hooks/useProjectExport", () => ({
  useProjectExport: () => ({
    accountState: null, exportDialogOpen: false, exportDownloadResult: null, exportElapsedSeconds: 0, exportMode: "project", exportName: "", exportProgressStep: 0,
    isAccountLoading: false, isCancellingExport: false, isExporting: false, isExportQueued: false, isPreparingExport: false, openExportDialog: vi.fn(),
    resumeExportDialog: vi.fn(), exportPreparationError: null, setExportDialogOpen: vi.fn(), setExportMode: vi.fn(), setExportName: vi.fn(), submitExport: vi.fn(), cancelExport: vi.fn(),
  }),
}));
// 화면 조각: 이 테스트가 보는 것은 상태 배선이라 그리지 않는다. 편집 핸들러가 들어 있는 두 컴포넌트는 props를 붙잡는다.
vi.mock("@/components/project/ProjectQuickEditPanel", () => ({
  ProjectQuickEditPanel: (props: unknown) => { harness.quickEditProps = props; return null; },
}));
vi.mock("@/components/editor/BubbleBuilderDialog", () => ({
  BubbleBuilderDialog: (props: unknown) => { harness.bubbleDialogProps = props; return null; },
}));
vi.mock("@/components/project/ProjectPreviewPanel", () => ({ ProjectPreviewPanel: (props: unknown) => { harness.previewProps = props; return null; } }));
vi.mock("@/components/project/MobileQuickEditPanel", () => ({ MobileQuickEditPanel: () => null }));
vi.mock("@/components/project/MobileScaledPreview", () => ({ MobileScaledPreview: () => null }));
vi.mock("@/components/project/MobileEditActionBar", () => ({ MobileEditActionBar: () => null }));
vi.mock("@/components/project/MobileEditActionRail", () => ({ MobileEditActionRail: () => null }));
vi.mock("@/components/project/MobileSectionNav", () => ({ MobileSectionNav: () => null }));
vi.mock("@/components/project/MobileGroupSlotList", () => ({ MobileGroupSlotList: () => null }));
vi.mock("@/components/project/ProjectGroupRail", () => ({ ProjectGroupRail: () => null }));
vi.mock("@/components/project/ProjectSectionRail", () => ({ ProjectSectionRail: () => null }));
vi.mock("@/components/project/MobileEditSheet", () => ({ MobileEditSheet: () => null, mobileSheetHeight: { collapsed: "0px", half: "0px", full: "0px" } }));
vi.mock("@/components/common/InAppBrowserNotice", () => ({ default: () => null }));

import ProjectImporterClient from "@/components/project/ProjectImporterClient";
import { createInitialThemeDraft, type ThemeDraft } from "@/lib/theme/project/draft";
import { clearAutosaveDraft, readAutosaveDraft, writeAutosaveDraft } from "@/lib/theme/project/autosaveDraft";
import { clearRecoveryDraft, readRecoveryDraft, saveRecoveryDraft } from "@/lib/theme/project/recoveryDraft";
import { createRoleDraftFromView } from "@/lib/theme/role/editorState";
import type { RoleDraft } from "@/lib/theme/role/projection";
import { roleToSlot, rolesVisibleOn, type CanonicalRole } from "@/lib/theme/role/registry";
import { getThemeSlots } from "@/lib/theme/templates";
import type { ThemePlatform } from "@/lib/theme/types";

const androidOnlyRole = [...rolesVisibleOn("android")].find((role) => !rolesVisibleOn("ios").has(role) && roleToSlot(role, "android")!.kind === "color" && !roleToSlot(role, "android")!.autoColorRecipe) as CanonicalRole;
/**
 * iOS가 활성일 때 보이는 iOS 전용 값. "기본 템플릿으로 시작"은 Android로 돌아가므로 이 값이 **숨겨진 role**이 된다 — 정본을 새로 심지 않으면 남는 쪽이 이 값이다.
 * (Android 전용 값은 Android로 돌아가면 다시 보이는 role이라 lift가 어차피 비운다. 변조를 잡으려면 iOS 전용 값이 필요하다.)
 */
const iosOnlyRole = [...rolesVisibleOn("ios")].find((role) => !rolesVisibleOn("android").has(role) && roleToSlot(role, "ios")!.kind === "color" && !roleToSlot(role, "ios")!.autoColorRecipe) as CanonicalRole;
const slotId = (role: CanonicalRole, platform: ThemePlatform) => roleToSlot(role, platform)!.id;

type Debug = { getPlatform: () => ThemePlatform; switchPlatform: (p: ThemePlatform) => { ok: boolean; reason?: string }; snapshot: () => { platform: ThemePlatform; roleDraft: null | { colors: Record<string, string | undefined> } } };
const debug = () => (window as unknown as { __editorDebug: Debug }).__editorDebug;

/** 활성 플랫폼의 기본 상태를 부트스트랩이 하는 방식 그대로 심고 편집기를 준비 상태로 만든다. */
async function loadPlatform(platform: ThemePlatform) {
  const view = createInitialThemeDraft(platform, "basic");
  await act(async () => {
    harness.bootstrap!.onRestored({ templateId: "basic", platform: platform, draft: view, roleDraft: createRoleDraftFromView(view, platform, "basic") } as never);
    harness.bootstrap!.setInitialLoadState({ status: "ready" } as never);
    harness.bootstrap!.onAutosaveArmed(null as never);
  });
}

/** iOS가 활성이고 숨겨진 Android 전용 색을 가진 편집 상태를 부트스트랩이 하는 방식 그대로 심는다. */
async function loadIosStateWithHiddenAndroidValue(expectedUpdatedAt: number | null = null) {
  const iosView = createInitialThemeDraft("ios", "basic");
  iosView.colors[slotId(iosOnlyRole, "ios")] = "#FF778899";
  const roleDraft: RoleDraft = createRoleDraftFromView(iosView, "ios", "basic");
  roleDraft.colors[androidOnlyRole] = "#FF334455";
  await act(async () => {
    harness.bootstrap!.onRestored({ templateId: "basic", platform: "ios", draft: iosView, roleDraft: roleDraft } as never);
    harness.bootstrap!.setInitialLoadState({ status: "ready" } as never);
    harness.bootstrap!.onAutosaveArmed(expectedUpdatedAt as never);
  });
}

beforeEach(async () => {
  vi.stubEnv("NEXT_PUBLIC_ROLE_DRAFT_READ_ENABLED", "1");
  vi.stubEnv("NEXT_PUBLIC_E2E_EDITOR_DEBUG", "1");
  harness.bootstrap = undefined;
  harness.quickEditProps = undefined;
  harness.bubbleDialogProps = undefined;
  await clearAutosaveDraft("user");
  await clearRecoveryDraft("user");
});
afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

describe("ProjectImporterClient: 기본 템플릿으로 시작 (정본 초기화)", () => {
  let resumeToken = "";
  async function renderIosStateThenStartDefault() {
    // 이전 작업이 남긴 로컬 초안: 자동 저장 레코드와 복구 초안 둘 다 숨겨진 값을 갖고 있다.
    const iosView = createInitialThemeDraft("ios", "basic");
    iosView.colors[slotId(iosOnlyRole, "ios")] = "#FF778899";
    const hidden = createRoleDraftFromView(iosView, "ios", "basic");
    hidden.colors[androidOnlyRole] = "#FF334455";
    await writeAutosaveDraft({ mode: "user", source: { templateId: "basic", platform: "ios", templateName: "x" }, editor: { activeSection: "main", activeGroup: "background" }, draft: iosView, roleDraft: hidden }, null);
    const recovery = await saveRecoveryDraft({
      editor: { mode: "user", templateId: "basic", platform: "ios", activeSection: "main", activeGroup: "background" },
      draft: iosView, roleDraft: hidden, exportOptions: { exportMode: "project", name: "x" }, resume: { reason: "login_required" },
    });
    // 지우기 전에 둘 다 실제로 있어야 "지워졌다"는 단언이 의미가 있다. 복구 초안은 토큰으로만 읽힌다.
    resumeToken = recovery.resume.token;
    const existing = await readAutosaveDraft("user");
    expect(existing).not.toBeNull();
    expect((await readRecoveryDraft("user", resumeToken))?.roleDraft?.colors[androidOnlyRole]).toBe("#FF334455");

    render(<ProjectImporterClient mode="user" />);
    // 갤러리에서 "새로 시작"을 고른 경우처럼, 부트스트랩이 기존 레코드의 시각을 조건부 교체 기준으로 넘긴다.
    await loadIosStateWithHiddenAndroidValue(existing!.updatedAt);
    expect(debug().snapshot().roleDraft?.colors[androidOnlyRole]).toBe("#FF334455");
    expect(debug().snapshot().roleDraft?.colors[iosOnlyRole]).toBe("#FF778899");
    expect(debug().getPlatform()).toBe("ios");

    // 불러오기 실패 화면 → "기본 템플릿으로 시작"
    await act(async () => { harness.bootstrap!.setInitialLoadState({ status: "error", message: "불러오지 못했습니다." } as never); });
    await userEvent.click(await screen.findByRole("button", { name: "기본 템플릿으로 시작" }));
  }

  it("플랫폼은 Android로, 정본은 기본값으로 돌아가고 숨겨진 role 값이 없다", async () => {
    await renderIosStateThenStartDefault();
    await waitFor(() => expect(debug().getPlatform()).toBe("android"));
    const state = debug().snapshot();
    expect(state.roleDraft?.colors).toEqual({});
    expect(state.roleDraft?.colors[androidOnlyRole]).toBeUndefined();
    expect(state.roleDraft?.colors[iosOnlyRole]).toBeUndefined();
  });

  it("직후 전환해도 이전 값이 되살아나지 않고, 화면 뷰에도 이전 값이 없다", async () => {
    await renderIosStateThenStartDefault();
    await waitFor(() => expect(debug().getPlatform()).toBe("android"));
    await act(async () => { expect(debug().switchPlatform("ios")).toEqual({ ok: true }); });
    await act(async () => { expect(debug().switchPlatform("android")).toEqual({ ok: true }); });
    expect(debug().snapshot().roleDraft?.colors).toEqual({});
    const colors = quickProps().colors;
    expect(Object.values(colors)).not.toContain("#FF334455");
    expect(Object.values(colors)).not.toContain("#FF778899");
    // 전환 왕복 뒤 iOS 뷰에서도 iOS 전용 값이 돌아오지 않는다.
    await act(async () => { debug().switchPlatform("ios"); });
    expect(Object.values(quickProps().colors)).not.toContain("#FF778899");
  });

  it("복구 초안은 지우고, 기존 자동 저장은 편집하기 전까지 그대로 둔다", async () => {
    await renderIosStateThenStartDefault();
    await waitFor(async () => {
      // 같은 토큰으로 읽어도 이제 없다(토큰이 틀려서 null인 것이 아님을 위 precondition이 보장한다).
      expect(await readRecoveryDraft("user", resumeToken)).toBeNull();
    });
    // 레코드 자체도 저장소에서 사라졌다.
    const { withThemeDatabaseStore, themeDatabaseStores } = await import("@/lib/theme/localDatabase");
    const recovery = await withThemeDatabaseStore(themeDatabaseStores.editorRecoveryDrafts, "readonly", (store) => store.get("editor-recovery:user"));
    expect(recovery).toBeUndefined();
    // debounce(2.5초)가 지나도 초안을 기본값으로 바꾼 것 자체는 편집으로 저장되지 않는다.
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 3000)); });
    const kept = await readAutosaveDraft("user");
    expect(kept?.source.platform).toBe("ios");
    expect(kept?.roleDraft?.colors[androidOnlyRole]).toBe("#FF334455");
  }, 15000);

  it("이후 자동 저장·내 템플릿 저장에도 이전 숨겨진 값이 실리지 않는다", async () => {
    await renderIosStateThenStartDefault();
    await waitFor(() => expect(debug().getPlatform()).toBe("android"));
    // 새 작업에서 편집 한 번 → 자동 저장(2.5초 debounce)
    await act(async () => { quickProps().onColorChange({ id: slotId("main_title_color", "android"), role: "main_title_color", kind: "color", section: "main" }, "#FF010203"); });
    await waitFor(async () => {
      const record = await readAutosaveDraft("user");
      expect(record).not.toBeNull();
      expect(record!.roleDraft?.colors[androidOnlyRole]).toBeUndefined();
      expect(record!.roleDraft?.colors[iosOnlyRole]).toBeUndefined();
      expect(record!.roleDraft?.colors.main_title_color).toBe("#FF010203");
    }, { timeout: 8000 });
  }, 15000);
});

describe("ProjectImporterClient: 플래그 꺼짐", () => {
  it("기본 템플릿으로 시작은 정본 없이 동작하고, 첫 편집이 기존 자동 저장을 교체할 때 숨겨진 값을 이어받지 않는다", async () => {
    vi.stubEnv("NEXT_PUBLIC_ROLE_DRAFT_READ_ENABLED", "0");
    const view: ThemeDraft = createInitialThemeDraft("android", "basic");
    const hidden = createRoleDraftFromView(view, "android", "basic");
    hidden.colors[iosOnlyRole] = "#FF778899";
    // 새로 여는 기본 템플릿과 식별 값이 같은 작업이다. 같은 작업으로 오인하면 숨겨진 값이 섞인다.
    const saved = await writeAutosaveDraft({ mode: "user", source: { templateId: "basic", platform: "android", templateName: "x" }, editor: { activeSection: "main", activeGroup: "background" }, draft: view, roleDraft: hidden }, null);
    const before = saved.status === "saved" ? saved.record : undefined;
    expect(before?.roleDraft?.colors[iosOnlyRole]).toBe("#FF778899");
    render(<ProjectImporterClient mode="user" />);
    await act(async () => {
      harness.bootstrap!.setInitialLoadState({ status: "error", message: "불러오지 못했습니다." } as never);
      harness.bootstrap!.onAutosaveArmed(before!.updatedAt as never);
    });
    await userEvent.click(await screen.findByRole("button", { name: "기본 템플릿으로 시작" }));
    await waitFor(() => expect(harness.quickEditProps).toBeDefined());
    expect((await readAutosaveDraft("user"))?.updatedAt).toBe(before!.updatedAt);
    expect(debug().snapshot().roleDraft).toBeNull();
    expect(debug().switchPlatform("ios")).toEqual({ ok: false, reason: "disabled" });

    await act(async () => { quickProps().onColorChange({ id: slotId("main_title_color", "android"), role: "main_title_color", kind: "color", section: "main" }, "#FF010203"); });
    await waitFor(async () => {
      const record = await readAutosaveDraft("user");
      expect(record!.updatedAt).not.toBe(before!.updatedAt);
      expect(record!.roleDraft?.colors.main_title_color).toBe("#FF010203");
      expect(record!.roleDraft?.colors[iosOnlyRole]).toBeUndefined();
    }, { timeout: 8000 });
  }, 15000);
});

describe("ProjectImporterClient: 슬롯 키로 쓰는 비동기 작업 중 플랫폼 전환", () => {
  const defer = <T,>() => {
    let resolve!: (value: T) => void;
    const promise = new Promise<T>((r) => { resolve = r; });
    return { promise, resolve };
  };
  const androidSlot = (role: string) => getThemeSlots("android").find((slot) => slot.role === role)!;

  // @good-test 2026-11-29 로컬: lib/theme/role/editorState.ts의 실수를 잡아냈다.
  it("추천 에셋 파일을 변환하는 동안에는 전환을 막고, 끝난 뒤 결과는 원래 플랫폼 슬롯에 쓰이며 전환이 가능해진다", async () => {
    const deferred = defer<File>();
    adminAssetToFile.mockReturnValue(deferred.promise);
    render(<ProjectImporterClient mode="user" />);
    await loadPlatform("android");
    const slot = androidSlot("chat_background");

    act(() => quickProps().onSelectAdminAsset(slot, { id: "asset-1", name: "a" }));
    let result!: { ok: boolean; reason?: string };
    act(() => { result = debug().switchPlatform("ios"); });
    expect(result).toEqual({ ok: false, reason: "materialization-pending" });
    expect(debug().getPlatform()).toBe("android");

    await act(async () => { deferred.resolve(new File([new Uint8Array(2)], "a.png", { type: "image/png" })); });
    expect(quickProps().uploads[slot.id]?.[0]?.id).toBe("asset-1");
    expect(quickProps().selections[slot.id]).toBe("asset-1");

    act(() => { result = debug().switchPlatform("ios"); });
    expect(result).toEqual({ ok: true });
    const iosSlot = getThemeSlots("ios").find((candidate) => candidate.role === "chat_background")!;
    expect(quickProps().uploads[iosSlot.id]?.[0]?.id).toBe("asset-1");
    // 이전 플랫폼 슬롯 키가 새 뷰에 새어 들어가지 않는다.
    expect(Object.keys(quickProps().uploads)).not.toContain(slot.id);
  });

  // @good-test 2026-11-29 로컬: lib/theme/role/editorState.ts의 실수를 잡아냈다.
  it("말풍선 짝 복사가 실패해도 대기 횟수가 풀려 전환할 수 있다", async () => {
    vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new Error("network"))));
    render(<ProjectImporterClient mode="user" />);
    await loadPlatform("android");
    await act(async () => { quickProps().onCopyBubbleToPair(androidSlot("bubble_me_1")); });
    let result!: { ok: boolean };
    act(() => { result = debug().switchPlatform("ios"); });
    expect(result).toEqual({ ok: true });
    vi.unstubAllGlobals();
  });

  // @good-test 2026-12-03 CI: components/project/hooks/useAiJob.ts의 실수를 잡아냈다.
  it("말풍선 짝 복사의 fetch가 진행 중이면 전환을 막고, 끝난 뒤 복사본은 원래 플랫폼 슬롯에 쓰인다", async () => {
    const deferred = defer<Response>();
    vi.stubGlobal("fetch", vi.fn((input: RequestInfo | URL) => {
      if (String(input).includes("/api/session")) {
        return Promise.resolve(new Response(JSON.stringify({ authenticated: false, isAdmin: false }), { status: 200 }));
      }
      return deferred.promise;
    }));
    render(<ProjectImporterClient mode="user" />);
    await loadPlatform("android");
    const source = androidSlot("bubble_me_1");
    const target = androidSlot("bubble_me_2");

    act(() => quickProps().onCopyBubbleToPair(source));
    let result!: { ok: boolean; reason?: string };
    act(() => { result = debug().switchPlatform("ios"); });
    expect(result).toEqual({ ok: false, reason: "materialization-pending" });

    await act(async () => { deferred.resolve(new Response(new Blob([new Uint8Array(3)], { type: "image/png" }))); });
    expect(Object.keys(quickProps().uploads)).toContain(target.id);
    act(() => { result = debug().switchPlatform("ios"); });
    expect(result).toEqual({ ok: true });
    expect(Object.keys(quickProps().uploads)).not.toContain(target.id);
    vi.unstubAllGlobals();
  });

  it("말풍선 빌더가 열려 있는 동안에는 전환을 막고, 닫으면 전환할 수 있다", async () => {
    render(<ProjectImporterClient mode="user" />);
    await loadPlatform("android");
    const bubble = androidSlot("bubble_me_1");
    act(() => previewProps().onSelectSlot(bubble.id));
    act(() => quickProps().onOpenBubbleBuilder());
    // 빌더 대화상자는 next/dynamic으로 지연 로딩되므로 로드가 끝날 때까지 기다린다.
    await waitFor(() => expect(harness.bubbleDialogProps).toBeTruthy());
    const dialog = () => harness.bubbleDialogProps as { open: boolean; onOpenChange: (open: boolean) => void };
    expect(dialog().open).toBe(true);

    let result!: { ok: boolean; reason?: string };
    act(() => { result = debug().switchPlatform("ios"); });
    expect(result).toEqual({ ok: false, reason: "busy" });
    expect(debug().getPlatform()).toBe("android");

    act(() => dialog().onOpenChange(false));
    act(() => { result = debug().switchPlatform("ios"); });
    expect(result).toEqual({ ok: true });
  });
});
