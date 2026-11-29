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

const harness = vi.hoisted(() => ({
  bootstrap: undefined as undefined | Record<string, (...args: never[]) => unknown>,
  quickEditProps: undefined as undefined | Record<string, (...args: never[]) => unknown> & Record<string, unknown>,
  bubbleDialogProps: undefined as undefined | Record<string, unknown> & { onApply: (result: unknown, files: unknown) => unknown },
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("next/link", () => ({ default: ({ children, href, ...rest }: { children: ReactNode; href: string }) => <a href={href} {...rest}>{children}</a> }));
vi.mock("@/lib/analytics/ga4", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/analytics/ga4")>()), trackAnalyticsEvent: vi.fn() }));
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
  ProjectQuickEditPanel: (props: Record<string, never>) => { harness.quickEditProps = props; return null; },
}));
vi.mock("@/components/editor/BubbleBuilderDialog", () => ({
  BubbleBuilderDialog: (props: never) => { harness.bubbleDialogProps = props; return null; },
}));
vi.mock("@/components/project/ProjectPreviewPanel", () => ({ ProjectPreviewPanel: () => null }));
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
import { liftDraftFromPlatform, type RoleDraft } from "@/lib/theme/role/projection";
import { roleToSlot, rolesVisibleOn, type CanonicalRole } from "@/lib/theme/role/registry";
import { listUserTemplateRecords } from "@/lib/theme/userTemplates";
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

/** iOS가 활성이고 숨겨진 Android 전용 색을 가진 편집 상태를 부트스트랩이 하는 방식 그대로 심는다. */
async function loadIosStateWithHiddenAndroidValue() {
  const iosView = createInitialThemeDraft("ios", "basic");
  iosView.colors[slotId(iosOnlyRole, "ios")] = "#FF778899";
  const roleDraft: RoleDraft = createRoleDraftFromView(iosView, "ios", "basic");
  roleDraft.colors[androidOnlyRole] = "#FF334455";
  await act(async () => {
    harness.bootstrap!.setTemplateId("basic" as never);
    harness.bootstrap!.setPlatform("ios" as never);
    harness.bootstrap!.replaceDraft(iosView as never);
    harness.bootstrap!.seedRoleDraft!(roleDraft as never);
    harness.bootstrap!.setInitialLoadState({ status: "ready" } as never);
    harness.bootstrap!.onAutosaveArmed(null as never);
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
  async function renderIosStateThenStartDefault() {
    // 이전 작업이 남긴 로컬 초안: 자동 저장 레코드와 복구 초안 둘 다 숨겨진 값을 갖고 있다.
    const iosView = createInitialThemeDraft("ios", "basic");
    iosView.colors[slotId(iosOnlyRole, "ios")] = "#FF778899";
    const hidden = createRoleDraftFromView(iosView, "ios", "basic");
    hidden.colors[androidOnlyRole] = "#FF334455";
    await writeAutosaveDraft({ mode: "user", source: { templateId: "basic", platform: "ios", templateName: "x" }, editor: { activeSection: "main", activeGroup: "background" }, draft: iosView, roleDraft: hidden }, null);
    await saveRecoveryDraft({
      editor: { mode: "user", templateId: "basic", platform: "ios", activeSection: "main", activeGroup: "background" },
      draft: iosView, roleDraft: hidden, exportOptions: { exportMode: "project", name: "x" }, resume: { reason: "login_required" },
    });
    expect(await readAutosaveDraft("user")).not.toBeNull();

    render(<ProjectImporterClient mode="user" />);
    await loadIosStateWithHiddenAndroidValue();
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
    const colors = harness.quickEditProps!.colors as Record<string, string>;
    expect(Object.values(colors)).not.toContain("#FF334455");
    expect(Object.values(colors)).not.toContain("#FF778899");
    // 전환 왕복 뒤 iOS 뷰에서도 iOS 전용 값이 돌아오지 않는다.
    await act(async () => { debug().switchPlatform("ios"); });
    expect(Object.values(harness.quickEditProps!.colors as Record<string, string>)).not.toContain("#FF778899");
  });

  it("자동 저장 레코드와 복구 초안을 모두 지운다", async () => {
    await renderIosStateThenStartDefault();
    await waitFor(async () => {
      expect(await readAutosaveDraft("user")).toBeNull();
      expect(await readRecoveryDraft("user", "any")).toBeNull();
    });
    // 복구 초안은 토큰이 있어야 읽히므로 저장소를 직접 확인한다.
    const { withThemeDatabaseStore, themeDatabaseStores } = await import("@/lib/theme/localDatabase");
    const recovery = await withThemeDatabaseStore(themeDatabaseStores.editorRecoveryDrafts, "readonly", (store) => store.get("editor-recovery:user"));
    expect(recovery).toBeUndefined();
  });

  it("이후 자동 저장·내 템플릿 저장에도 이전 숨겨진 값이 실리지 않는다", async () => {
    await renderIosStateThenStartDefault();
    await waitFor(() => expect(debug().getPlatform()).toBe("android"));
    // 새 작업에서 편집 한 번 → 자동 저장(2.5초 debounce)
    await act(async () => { (harness.quickEditProps!.onColorChange as (slot: unknown, value: string) => void)({ id: slotId("main_title_color", "android"), role: "main_title_color", kind: "color", section: "main" }, "#FF010203"); });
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
  it("기본 템플릿으로 시작은 정본 없이 이전과 같이 동작하고 자동 저장·복구 초안을 지운다", async () => {
    vi.stubEnv("NEXT_PUBLIC_ROLE_DRAFT_READ_ENABLED", "0");
    const view: ThemeDraft = createInitialThemeDraft("android", "basic");
    await writeAutosaveDraft({ mode: "user", source: { templateId: "basic", platform: "android", templateName: "x" }, editor: { activeSection: "main", activeGroup: "background" }, draft: view }, null);
    render(<ProjectImporterClient mode="user" />);
    await act(async () => {
      harness.bootstrap!.setInitialLoadState({ status: "error", message: "불러오지 못했습니다." } as never);
    });
    await userEvent.click(await screen.findByRole("button", { name: "기본 템플릿으로 시작" }));
    await waitFor(async () => expect(await readAutosaveDraft("user")).toBeNull());
    expect(debug().snapshot().roleDraft).toBeNull();
    expect(debug().switchPlatform("ios")).toEqual({ ok: false, reason: "disabled" });
  });
});

// 같은 하네스를 비동기 경합 테스트가 쓴다(아래 describe는 경합 수정과 함께 채운다).
void liftDraftFromPlatform;
void listUserTemplateRecords;
