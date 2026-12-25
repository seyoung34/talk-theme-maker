import { act, cleanup, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * 플랫폼 토글·기기 프레임의 **게이트 조합**(2b-2b). 세션 훅(`useAdminSession`)을 값으로 고정해서, 게이트의 다른 조건
 * (토글 플래그·읽기 플래그·관리자 편집기)이 **혼자서** 토글과 프레임을 막는지 본다.
 *
 * `platformToggle.test.tsx`는 실제 세션 훅을 쓴다. 그 훅은 플래그가 꺼져 있으면 요청도 하지 않고 `false`를 돌려주므로, 거기서는
 * 게이트의 플래그 검사를 지워도(관리자 세션 하나로 결정) 결과가 같아 감지하지 못한다. 이 파일은 그 이중 방어 한쪽을 일부러 풀어 놓는다.
 *
 * 미리보기 패널·모바일 액션바는 실제 컴포넌트를 쓰고(프레임 DOM·CSS·`inert` 래퍼를 직접 본다), 그 안의 화면 조각만 스텁으로 바꾼다.
 */

const harness = vi.hoisted(() => ({
  bootstrap: undefined as undefined | Record<string, (...args: never[]) => unknown>,
  isAdminSession: true,
  viewport: "desktop" as "desktop" | "mobile",
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("next/link", () => ({ default: ({ children, href, ...rest }: { children: ReactNode; href: string }) => <a href={href} {...rest}>{children}</a> }));
vi.mock("@/lib/analytics/ga4", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/analytics/ga4")>()), trackAnalyticsEvent: vi.fn() }));
vi.mock("@/components/project/hooks/useAdminSession", () => ({ useAdminSession: () => harness.isAdminSession }));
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
// 실제 `ProjectPreviewPanel`을 쓰므로 그 안의 화면 조각만 스텁으로 둔다.
vi.mock("@/components/preview/ChatroomPreview", () => ({ ChatroomPreview: () => <div data-testid="chatroom" /> }));
vi.mock("@/components/preview/CommonAssetsPreview", () => ({ CommonAssetsPreview: () => <div data-testid="common" /> }));
vi.mock("@/components/preview/PasscodePreview", () => ({ PasscodePreview: () => <div data-testid="passcode" /> }));
vi.mock("@/components/preview/ThemeScreensPreview", () => ({ ThemeScreensPreview: () => <div data-testid="screens" /> }));
vi.mock("@/components/project/ProjectQuickEditPanel", () => ({ ProjectQuickEditPanel: () => null }));
vi.mock("@/components/editor/BubbleBuilderDialog", () => ({ BubbleBuilderDialog: () => null }));
vi.mock("@/components/project/MobileQuickEditPanel", () => ({ MobileQuickEditPanel: () => null }));
vi.mock("@/components/project/MobileScaledPreview", () => ({
  MobileScaledPreview: ({ children, framed }: { children: ReactNode; framed?: boolean }) => <div data-testid="mobile-scaled" data-framed={String(Boolean(framed))}>{children}</div>,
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

type Flags = { toggle: string; read: string };
const allOn: Flags = { toggle: "1", read: "1" };

async function renderEditor({ flags = allOn, isAdminSession = true, mode = "user" }: { flags?: Flags; isAdminSession?: boolean; mode?: "user" | "admin" } = {}) {
  vi.stubEnv("NEXT_PUBLIC_PLATFORM_TOGGLE_ENABLED", flags.toggle);
  vi.stubEnv("NEXT_PUBLIC_ROLE_DRAFT_READ_ENABLED", flags.read);
  harness.isAdminSession = isAdminSession;
  const view = createInitialThemeDraft("android", "basic");
  const utils = render(<ProjectImporterClient mode={mode} />);
  await act(async () => {
    harness.bootstrap!.onRestored({ templateId: "basic", platform: "android", draft: view, roleDraft: createRoleDraftFromView(view, "android", "basic") } as never);
    harness.bootstrap!.setInitialLoadState({ status: "ready" } as never);
    harness.bootstrap!.onAutosaveArmed(null as never);
  });
  return utils;
}

/** 토글·프레임이 DOM에 남긴 흔적 전부: 토글 마크업, 프레임 표식, 프레임 CSS(모양·`cqh` 폭), 크기 격리. */
function frameTraces(container: HTMLElement) {
  const html = container.innerHTML;
  return {
    toggle: container.querySelectorAll("[data-platform-toggle]").length + screen.queryAllByRole("group", { name: "편집 플랫폼" }).length,
    frameMarker: container.querySelectorAll("[data-preview-frame]").length,
    frameCss: html.includes("rounded-[42px]") || html.includes("46.154cqh"),
    containerType: html.includes("container-type"),
    mobileFramed: screen.queryAllByTestId("mobile-scaled").some((node) => node.getAttribute("data-framed") === "true"),
  };
}
const mobileTraces = { toggle: 0, frameMarker: 2, frameCss: true, containerType: true, mobileFramed: true };
const desktopTraces = { toggle: 0, frameMarker: 2, frameCss: true, containerType: true, mobileFramed: false };

beforeEach(async () => {
  vi.stubEnv("NEXT_PUBLIC_E2E_EDITOR_DEBUG", "1");
  harness.bootstrap = undefined;
  harness.isAdminSession = true;
  harness.viewport = "desktop";
  await clearAutosaveDraft("user");
  await clearRecoveryDraft("user");
});
afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

describe("게이트가 닫히면 토글은 없고 데스크톱 프레임은 표시한다", () => {
  const closedGates: Array<[string, { flags?: Flags; mode?: "user" | "admin" }]> = [
    ["(a) 토글 플래그 꺼짐", { flags: { toggle: "0", read: "1" } }],
    ["(b) 읽기 플래그 꺼짐", { flags: { toggle: "1", read: "0" } }],
    ["(c) 둘 다 꺼짐", { flags: { toggle: "0", read: "0" } }],
    ["(d) 시스템 템플릿 관리자 편집기(mode=admin)", { mode: "admin" }],
  ];

  for (const viewport of ["desktop", "mobile"] as const) {
    it.each(closedGates)(`${viewport}: %s`, async (_name, options) => {
      harness.viewport = viewport;
      const { container } = await renderEditor({ ...options, isAdminSession: true });
      expect(frameTraces(container)).toEqual(viewport === "desktop" ? desktopTraces : mobileTraces);
    });
  }

  it("닫힌 게이트에서도 데스크톱 채팅방 레이어에 프레임이 있다", async () => {
    const { container } = await renderEditor({ flags: { toggle: "0", read: "1" } });
    expect(container.querySelector('[data-testid="chatroom"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="chatroom"]')!.closest("[data-preview-frame]")).not.toBeNull();
  });
});

describe("일반 사용자도 플랫폼 전환을 사용할 수 있다", () => {
  it("desktop: 관리자 세션 없이 토글을 표시한다", async () => {
    const { container } = await renderEditor({ isAdminSession: false });
    expect(frameTraces(container).toggle).toBeGreaterThan(0);
  });
});

describe("추천 선택 사전 정리의 편집 모드 경계", () => {
  it.each(["user", "admin"] as const)("%s 모드의 catalog 로드", async (mode) => {
    await renderEditor({ mode });
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({ denied: [] }), { status: 200 }));
    try {
      const view = createInitialThemeDraft("android", "basic");
      view.uploads["android-tab-friends"] = [{ id: "entry", catalog: {
        selection: { kind: "catalog", assetId: "tpl:entry", revision: 1, variantKey: "canonical" },
        fileName: "icon.png", mimeType: "image/png", size: 10, sourceScale: 1, width: 24, height: 24, pngSignatureVerified: true,
      } }];
      await act(async () => { harness.bootstrap!.setInitialLoadState({ status: "loading" } as never); });
      await act(async () => {
        harness.bootstrap!.onRestored({ templateId: "basic", platform: "android", draft: view } as never);
        harness.bootstrap!.setInitialLoadState({ status: "ready" } as never);
      });
      const validations = fetchSpy.mock.calls.filter(([url]) => url === "/api/theme-assets/validate-selections");
      expect(validations.length).toBe(mode === "admin" ? 0 : 1);
      await act(async () => { harness.bootstrap!.onRestored({ templateId: "basic", platform: "android", draft: { ...view, uploads: {} } } as never); });
      expect(fetchSpy.mock.calls.filter(([url]) => url === "/api/theme-assets/validate-selections")).toHaveLength(validations.length);
    } finally {
      fetchSpy.mockRestore();
    }
  });
});

describe("모든 조건을 만족하면 토글과 프레임이 함께 나온다(양성)", () => {
  it("desktop: 토글 + 프레임 표식 + 프레임 CSS + 크기 격리", async () => {
    const { container } = await renderEditor();
    const traces = frameTraces(container);
    expect(traces.toggle).toBeGreaterThan(0);
    expect(traces.frameMarker).toBeGreaterThan(0);
    expect(traces.frameCss).toBe(true);
    expect(traces.containerType).toBe(true);
  });

  // @good-test 2026-12-12 로컬: components/project/ProjectImporterClient.tsx의 실수를 잡아냈다.
  it("mobile: 액션바 토글 + 프레임 + framed 경로", async () => {
    harness.viewport = "mobile";
    const { container } = await renderEditor();
    const traces = frameTraces(container);
    expect(traces.toggle).toBe(0); // 접힌 메뉴 안에서 표시
    expect(traces.frameMarker).toBeGreaterThan(0);
    expect(traces.mobileFramed).toBe(true);
  });
});
