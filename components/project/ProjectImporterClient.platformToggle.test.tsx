import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * `ProjectImporterClient`의 플랫폼 토글 배선(2b-2b): 노출 조건, 전환 연결, 거부 사유별 비활성·안내, 기기 프레임 조건.
 * 부트스트랩·내보내기·자동 색상 훅과 무거운 화면 조각은 스텁으로 바꾸고, 헤더·`PlatformToggle`·`useAdminSession`·`useRoleEditorState`는 실제로 돌린다.
 */

type PreviewProps = { deviceFrame?: boolean; passcodeMode: "number" | "pattern"; onPasscodeModeChange: (mode: "number" | "pattern") => void };
const harness = vi.hoisted(() => ({
  bootstrap: undefined as undefined | Record<string, (...args: never[]) => unknown>,
  previewProps: undefined as unknown,
  viewport: "desktop" as "desktop" | "mobile",
  exportOptions: undefined as undefined | { systemTemplateVariantId?: string | null; systemTemplateBundleId?: string | null },
  recommendations: {} as Record<string, string>,
  quickProps: undefined as unknown,
}));
const previewProps = () => harness.previewProps as PreviewProps;

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("next/link", () => ({ default: ({ children, href, ...rest }: { children: ReactNode; href: string }) => <a href={href} {...rest}>{children}</a> }));
vi.mock("@/lib/analytics/ga4", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/analytics/ga4")>()), trackAnalyticsEvent: vi.fn() }));
vi.mock("@/components/project/hooks/useSingleEditorTab", () => ({ useSingleEditorTab: () => "acquired" }));
vi.mock("@/components/project/hooks/useViewportMode", () => ({ useViewportMode: () => harness.viewport }));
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
    chatPalettePending: false, contrastWarnings: {}, imageColorPaletteError: undefined, mainBackgroundFile: undefined, mainColorRecommendations: harness.recommendations,
    mainPalettePending: false, passcodeImageColorPaletteError: undefined, passcodePalettePending: false,
  }),
}));
vi.mock("@/components/project/hooks/useProjectExport", () => ({
  useProjectExport: (options: { systemTemplateVariantId?: string | null; systemTemplateBundleId?: string | null }) => {
    harness.exportOptions = options;
    return {
      accountState: null, exportDialogOpen: false, exportDownloadResult: null, exportElapsedSeconds: 0, exportMode: "project", exportName: "", exportProgressStep: 0,
      isAccountLoading: false, isCancellingExport: false, isExporting: false, isExportQueued: false, isPreparingExport: false, openExportDialog: vi.fn(),
      resumeExportDialog: vi.fn(), exportPreparationError: null, setExportDialogOpen: vi.fn(), setExportMode: vi.fn(), setExportName: vi.fn(), submitExport: vi.fn(), cancelExport: vi.fn(),
    };
  },
}));
vi.mock("@/components/project/ProjectQuickEditPanel", () => ({ ProjectQuickEditPanel: (props: unknown) => { harness.quickProps = props; return null; } }));
vi.mock("@/components/editor/BubbleBuilderDialog", () => ({ BubbleBuilderDialog: () => null }));
vi.mock("@/components/project/ProjectPreviewPanel", () => ({ ProjectPreviewPanel: (props: unknown) => { harness.previewProps = props; return null; } }));
vi.mock("@/components/project/MobileQuickEditPanel", () => ({ MobileQuickEditPanel: () => null }));
vi.mock("@/components/project/MobileScaledPreview", () => ({
  MobileScaledPreview: ({ children, framed }: { children: ReactNode; framed?: boolean }) => <div data-testid="mobile-scaled" data-framed={String(Boolean(framed))}>{children}</div>,
}));
vi.mock("@/components/project/MobileEditActionBar", () => ({
  MobileEditActionBar: ({ platformControl }: { platformControl?: ReactNode }) => <div data-testid="mobile-action-bar">{platformControl}</div>,
}));
vi.mock("@/components/project/MobileEditActionRail", () => ({ MobileEditActionRail: () => null }));
vi.mock("@/components/project/MobileSectionNav", () => ({ MobileSectionNav: () => null }));
vi.mock("@/components/project/MobileGroupSlotList", () => ({ MobileGroupSlotList: () => null }));
vi.mock("@/components/project/ProjectGroupRail", () => ({ ProjectGroupRail: () => null }));
vi.mock("@/components/project/ProjectSectionRail", () => ({ ProjectSectionRail: () => null }));
vi.mock("@/components/project/MobileEditSheet", () => ({ MobileEditSheet: () => null, mobileSheetHeight: { collapsed: "0px", half: "0px", full: "0px" } }));
vi.mock("@/components/common/InAppBrowserNotice", () => ({ default: () => null }));

import ProjectImporterClient from "@/components/project/ProjectImporterClient";
import { createInitialThemeDraft } from "@/lib/theme/project/draft";
import { clearAutosaveDraft } from "@/lib/theme/project/autosaveDraft";
import { clearRecoveryDraft } from "@/lib/theme/project/recoveryDraft";
import { createRoleDraftFromView } from "@/lib/theme/role/editorState";
import { getThemeSlots, type ThemeAssetSlot } from "@/lib/theme/templates";
import type { ThemePlatform } from "@/lib/theme/types";

type Debug = { getPlatform: () => ThemePlatform };
const debug = () => (window as unknown as { __editorDebug: Debug }).__editorDebug;

type Env = { toggle: string; read: string };
const flagsOn: Env = { toggle: "1", read: "1" };
const sessionCalls = vi.fn();

function stubSession(isAdmin: boolean) {
  sessionCalls.mockClear();
  vi.stubGlobal("fetch", vi.fn((url: string) => {
    if (url === "/api/session") {
      sessionCalls();
      return Promise.resolve({ ok: true, json: () => Promise.resolve({ user: isAdmin ? { email: null } : null, isAdmin }) });
    }
    return Promise.reject(new Error(`unexpected fetch ${url}`));
  }));
}

/** 부트스트랩이 복원 결과를 넘기는 것과 같은 모양으로 상태를 바꾼다. 안 넘긴 필드는 기본 Android 초안이다. */
function restoreState(state: Record<string, unknown>) {
  const platform = (state.platform as ThemePlatform | undefined) ?? "android";
  harness.bootstrap!.onRestored({ templateId: "basic", platform, draft: createInitialThemeDraft(platform, "basic"), ...state } as never);
}

async function renderEditor({
  env = flagsOn,
  isAdmin = true,
  mode = "user",
  platform = "android",
  systemTemplate = false,
  switchFlag = "1",
}: { env?: Env; isAdmin?: boolean; mode?: "user" | "admin"; platform?: ThemePlatform; systemTemplate?: boolean | "merged"; switchFlag?: string } = {}) {
  vi.stubEnv("NEXT_PUBLIC_PLATFORM_TOGGLE_ENABLED", env.toggle);
  vi.stubEnv("NEXT_PUBLIC_ROLE_DRAFT_READ_ENABLED", env.read);
  vi.stubEnv("NEXT_PUBLIC_SYSTEM_TEMPLATE_SWITCH_ENABLED", switchFlag);
  stubSession(isAdmin);
  render(<ProjectImporterClient mode={mode} />);
  const view = createInitialThemeDraft(platform, "basic");
  await act(async () => {
    // "merged": 양쪽 variant를 합쳐 연 경우(3a). 합침 표시가 있어야 저장 없이 전환할 수 있다.
    const roleMerge = systemTemplate === "merged" ? { roleMerge: { variantIds: { android: "system-template:x", ios: "system-template:y" } } } : {};
    harness.bootstrap!.onRestored({
      templateId: "basic",
      platform,
      draft: view,
      roleDraft: createRoleDraftFromView(view, platform, "basic"),
      ...(systemTemplate ? { activeSystemTemplate: { id: "system-template:x", title: "x", tags: [], status: "published", visibility: "public", pricingType: "free", ...roleMerge } } : {}),
    } as never);
    harness.bootstrap!.setInitialLoadState({ status: "ready" } as never);
    harness.bootstrap!.onAutosaveArmed(null as never);
  });
  // 세션 응답이 상태에 반영될 시간을 준다.
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
}

const toggleGroup = () => screen.queryByRole("group", { name: "편집 플랫폼" });
const platformPill = (name: string) => screen.queryByText(name, { selector: "div" });

beforeEach(async () => {
  vi.stubEnv("NEXT_PUBLIC_E2E_EDITOR_DEBUG", "1");
  harness.bootstrap = undefined;
  harness.previewProps = undefined;
  harness.viewport = "desktop";
  harness.exportOptions = undefined;
  harness.recommendations = {};
  harness.quickProps = undefined;
  await clearAutosaveDraft("user");
  await clearRecoveryDraft("user");
});

it("개별 자동 맞춤을 취소해 이전 색을 복구하고 다른 슬롯 편집을 유지한다", async () => {
  const slots = getThemeSlots("android");
  const slot = slots.find((item) => item.role === "main_title_color")!;
  const other = slots.find((item) => item.role === "chat_background_color")!;
  harness.recommendations = { [slot.id]: "#ABCDEF" };
  await renderEditor();
  type Quick = { onColorChange: (slot: ThemeAssetSlot, value: string) => void; onApplyAutoColor: () => void; colors: Record<string, string> };
  const quick = () => harness.quickProps as Quick;
  act(() => quick().onColorChange(slot, "#123456"));
  act(() => quick().onApplyAutoColor());
  expect(screen.getByText(`‘${slot.label}’ 색을 배경에 맞췄어요`)).toBeTruthy();
  act(() => quick().onColorChange(other, "#654321"));
  await userEvent.click(screen.getByRole("button", { name: "실행 취소" }));
  expect(quick().colors[slot.id]).toBe("#123456");
  expect(quick().colors[other.id]).toBe("#654321");
  expect(screen.getByText("되돌렸어요")).toBeTruthy();
});

// @good-test 2026-12-14 로컬: components/project/HeaderNotice.tsx의 실수를 잡아냈다.
it("자동 맞춤 대상 색을 다시 직접 편집하면 실행 취소가 만료된다", async () => {
  const slot = getThemeSlots("android").find((item) => item.role === "main_title_color")!;
  harness.recommendations = { [slot.id]: "#ABCDEF" };
  await renderEditor();
  type Quick = { onColorChange: (slot: ThemeAssetSlot, value: string) => void; onApplyAutoColor: () => void };
  const quick = () => harness.quickProps as Quick;
  act(() => quick().onColorChange(slot, "#123456"));
  act(() => quick().onApplyAutoColor());
  expect(screen.getByRole("button", { name: "실행 취소" })).toBeTruthy();
  act(() => quick().onColorChange(slot, "#654321"));
  expect(screen.queryByRole("button", { name: "실행 취소" })).toBeNull();
});
afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("플랫폼 토글 노출 조건", () => {
  it("keeps restored AI provenance across platform toggles and clears it on template changes", async () => {
    await renderEditor();
    const provenance = { schema: 1, jobId: "restored", appliedRevision: 2, baseline: {}, appliedAt: new Date().toISOString() };
    act(() => restoreState({ aiProject: provenance }));
    const aiExport = () => harness.exportOptions as { aiProvenance?: { appliedRevision: number } | null };
    expect(aiExport().aiProvenance?.appliedRevision).toBe(2);
    await userEvent.click(screen.getByRole("button", { name: "iOS" }));
    expect(aiExport().aiProvenance?.appliedRevision).toBe(2);
    act(() => restoreState({ platform: "ios", activeSystemTemplate: { id: "system-template:changed", title: "changed", tags: [], status: "published", visibility: "public", pricingType: "free" } }));
    expect(aiExport().aiProvenance).toBeNull();
  });
  it("Android 패턴 선택 뒤 iOS 미리보기는 숫자 모드를 받는다", async () => {
    await renderEditor();
    act(() => previewProps().onPasscodeModeChange("pattern"));
    expect(previewProps().passcodeMode).toBe("pattern");
    await userEvent.click(screen.getByRole("button", { name: "iOS" }));
    expect(debug().getPlatform()).toBe("ios");
    expect(previewProps().passcodeMode).toBe("number");
  });
  it("모든 조건을 만족하면 토글과 기기 프레임이 보이고, 기존 정적 플랫폼 표시는 토글로 대체된다", async () => {
    await renderEditor();
    expect(toggleGroup()).not.toBeNull();
    expect(platformPill("Android")).toBeNull();
    expect(previewProps().deviceFrame).toBe(true);
    expect(screen.getByRole("button", { name: "Android" }).getAttribute("aria-pressed")).toBe("true");
  });

  it.each([
    ["토글 플래그 꺼짐", { env: { toggle: "0", read: "1" }, isAdmin: true }],
    ["토글 플래그 없음(빈 값)", { env: { toggle: "", read: "1" }, isAdmin: true }],
    ["읽기 플래그 꺼짐", { env: { toggle: "1", read: "0" }, isAdmin: true }],
    ["시스템 템플릿 관리자 편집기", { env: flagsOn, isAdmin: true, mode: "admin" as const }],
  ])("%s: 토글 없이 플랫폼 표시와 데스크톱 프레임을 보여준다", async (_name, options) => {
    await renderEditor(options);
    expect(toggleGroup()).toBeNull();
    expect(document.querySelector("[data-platform-toggle]")).toBeNull();
    expect(screen.queryByRole("button", { name: "iOS" })).toBeNull();
    expect(platformPill("Android")).not.toBeNull();
    expect(previewProps().deviceFrame).toBe(true);
  });

  // 플랫폼 토글이 없는 경우에도 헤더의 주요 동작과 정적 플랫폼 표시를 유지한다.
  it.each([
    ["토글 플래그 꺼짐", { env: { toggle: "0", read: "1" }, isAdmin: true }],
    ["시스템 템플릿 관리자 편집기", { env: flagsOn, isAdmin: true, mode: "admin" as const }],
  ])("%s: 데스크톱 헤더의 주요 동작을 유지한다", async (_name, options) => {
    await renderEditor(options);
    expect(screen.getByRole("button", { name: "편집 종료" })).toBeTruthy();
    expect(platformPill("Android")).not.toBeNull();
    expect(screen.queryByRole("group", { name: "잠금 방식" })).toBeNull();
  });

  it("개발 환경에서 검토 권한을 확인하기 위해 세션을 조회한다", async () => {
    await renderEditor({ env: { toggle: "0", read: "1" } });
    expect(sessionCalls).toHaveBeenCalledTimes(1);
    cleanup();
    await renderEditor({ env: flagsOn, mode: "admin" });
    expect(sessionCalls).toHaveBeenCalledTimes(1);
    cleanup();
    await renderEditor({ env: flagsOn, isAdmin: false });
    expect(sessionCalls).toHaveBeenCalledTimes(1);
  });

  // @good-test 2026-12-12 로컬: components/project/ProjectImporterClient.tsx의 실수를 잡아냈다.
  it("모바일에서도 같은 조건으로 액션바에 토글이 들어간다", async () => {
    harness.viewport = "mobile";
    await renderEditor({ isAdmin: false });
    expect(toggleGroup()).not.toBeNull();
    expect(screen.getByTestId("mobile-scaled").getAttribute("data-framed")).toBe("true");
    expect(previewProps().deviceFrame).toBe(true);
    cleanup();
    await renderEditor();
    expect(screen.getByTestId("mobile-action-bar").querySelector("[data-platform-toggle]")).not.toBeNull();
    expect(toggleGroup()).not.toBeNull();
    expect(previewProps().deviceFrame).toBe(true);
    expect(screen.getByTestId("mobile-scaled").getAttribute("data-framed")).toBe("true");
  });
});

describe("플랫폼 토글 동작", () => {
  it("모바일에서도 합치지 못한 시스템 템플릿의 전환을 막는다", async () => {
    harness.viewport = "mobile";
    await renderEditor({ systemTemplate: true });
    const ios = screen.getByRole("button", { name: "iOS" });
    expect(ios).toBeDisabled();
    await userEvent.click(ios);
    expect(debug().getPlatform()).toBe("android");
  });
  // @good-test 2026-11-30 로컬: components/project/ProjectImporterClient.tsx의 실수를 잡아냈다.
  it("클릭하면 switchPlatform으로 전환하고 활성 플랫폼만 바뀐다", async () => {
    await renderEditor();
    expect(debug().getPlatform()).toBe("android");
    await userEvent.click(screen.getByRole("button", { name: "iOS" }));
    expect(debug().getPlatform()).toBe("ios");
    expect(screen.getByRole("button", { name: "iOS" }).getAttribute("aria-pressed")).toBe("true");
    await userEvent.click(screen.getByRole("button", { name: "Android" }));
    expect(debug().getPlatform()).toBe("android");
  });

  it("시스템 템플릿을 열었으면 반대 플랫폼은 비활성이고 \"내 템플릿 저장 후 전환\"을 알린다", async () => {
    await renderEditor({ systemTemplate: true });
    const ios = screen.getByRole("button", { name: "iOS" }) as HTMLButtonElement;
    expect(ios.disabled).toBe(true);
    expect(screen.getByRole("status").textContent).toBe("내 템플릿 저장 후 전환");
    await userEvent.click(ios);
    expect(debug().getPlatform()).toBe("android");
  });

  it("양쪽 variant를 합쳐 연 시스템 템플릿은 저장 없이 전환할 수 있고 안내 문구도 없다", async () => {
    await renderEditor({ systemTemplate: "merged" });
    expect((screen.getByRole("button", { name: "iOS" }) as HTMLButtonElement).disabled).toBe(false);
    expect(screen.queryByRole("status")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "iOS" }));
    expect(debug().getPlatform()).toBe("ios");
  });

  it("합침 표시가 있어도 시스템 템플릿 전환 플래그가 꺼져 있으면 전환을 거부하고 기존 안내를 보인다", async () => {
    await renderEditor({ systemTemplate: "merged", switchFlag: "0" });
    const ios = screen.getByRole("button", { name: "iOS" }) as HTMLButtonElement;
    expect(ios.disabled).toBe(true);
    expect(screen.getByRole("status").textContent).toBe("내 템플릿 저장 후 전환");
    await userEvent.click(ios);
    expect(debug().getPlatform()).toBe("android");
  });

  it("합쳐 연 시스템 템플릿은 전환한 플랫폼의 variant를 내보내기 출처로 보낸다(합치지 않았으면 연 variant 그대로)", async () => {
    await renderEditor({ systemTemplate: "merged" });
    expect(harness.exportOptions?.systemTemplateVariantId).toBe("system-template:x");
    await userEvent.click(screen.getByRole("button", { name: "iOS" }));
    expect(harness.exportOptions?.systemTemplateVariantId).toBe("system-template:y");
    await userEvent.click(screen.getByRole("button", { name: "Android" }));
    expect(harness.exportOptions?.systemTemplateVariantId).toBe("system-template:x");
  });

  it("내 템플릿으로 저장한 뒤에는 시스템 템플릿에서 시작했어도 전환할 수 있다", async () => {
    await renderEditor({ systemTemplate: true });
    await act(async () => { restoreState({ activeUserTemplate: { id: "u1", name: "mine", createdAt: 1 } }); });
    expect((screen.getByRole("button", { name: "iOS" }) as HTMLButtonElement).disabled).toBe(false);
    expect(screen.queryByRole("status")).toBeNull();
  });
});
