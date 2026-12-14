import { act, cleanup, render } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * 기본 선택 리셋(예전 `skipDefaultSelectionResetRef` + `slots/templateId` effect)의 특성 고정.
 *
 * 그 effect는 마운트와 플랫폼·템플릿 변경 때 `candidateSelections`를 기본값으로 덮었고, 부트스트랩·플랫폼 전환·AI 적용이
 * 일회성 플래그로 건너뛰게 했다. 실제로 값을 바꾸는 경우는 "초안이 비어 있는 첫 마운트" 하나뿐이다. 복구 초안 재개처럼
 * 플래그 없이 플랫폼만 바뀌는 경로에서는 복원한 선택을 덮어 버리는 결함이었다.
 */
type QuickEditProps = { selections: Record<string, string | undefined> };
const harness = vi.hoisted(() => ({
  bootstrap: undefined as undefined | Record<string, (...args: never[]) => unknown>,
  quickEditProps: undefined as unknown,
  previewProps: undefined as unknown,
  bubbleDialogProps: undefined as unknown,
}));
const quickProps = () => harness.quickEditProps as QuickEditProps;

vi.mock("@/components/project/hooks/useSingleEditorTab", () => ({ useSingleEditorTab: () => "acquired" }));
vi.mock("@/components/project/hooks/useViewportMode", () => ({ useViewportMode: () => "desktop" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("next/link", () => ({ default: ({ children, href, ...rest }: { children: ReactNode; href: string }) => <a href={href} {...rest}>{children}</a> }));
vi.mock("@/lib/analytics/ga4", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/analytics/ga4")>()), trackAnalyticsEvent: vi.fn() }));
const adminAssetToFile = vi.hoisted(() => vi.fn());
vi.mock("@/lib/theme/adminAssets", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/theme/adminAssets")>()), adminAssetToFile }));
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

import ProjectImporterClient from "@/components/project/ProjectImporterClient";
import { autoMainPaletteCandidateId } from "@/lib/theme/autoColor";
import { createInitialThemeDraft } from "@/lib/theme/project/draft";
import { clearAutosaveDraft } from "@/lib/theme/project/autosaveDraft";
import { clearRecoveryDraft } from "@/lib/theme/project/recoveryDraft";
import { getThemeSlots } from "@/lib/theme/templates";

const androidAutoColorSlot = getThemeSlots("android").find((slot) => slot.kind === "color" && slot.autoColorRecipe)!;
const iosBubble = getThemeSlots("ios").find((slot) => slot.role === "bubble_me_1")!;

beforeEach(async () => {
  harness.bootstrap = undefined;
  harness.quickEditProps = undefined;
  await clearAutosaveDraft("user");
  await clearRecoveryDraft("user");
});
afterEach(() => cleanup());

describe("ProjectImporterClient: 기본 선택", () => {
  it("부트스트랩이 초안을 채우지 않는 첫 진입에서도 자동 색 슬롯이 기본 연동 상태로 시작한다", async () => {
    render(<ProjectImporterClient mode="user" />);
    await act(async () => { harness.bootstrap!.setInitialLoadState({ status: "ready" } as never); });
    expect(quickProps().selections[androidAutoColorSlot.id]).toBe(autoMainPaletteCandidateId);
  });

  it("복구 초안처럼 플래그 없이 플랫폼만 바꿔 초안을 통째로 넣으면 복원한 선택이 그대로 남는다", async () => {
    render(<ProjectImporterClient mode="user" />);
    const restored = createInitialThemeDraft("ios", "basic");
    restored.candidateSelections[iosBubble.id] = `${iosBubble.id}:upload:restored`;
    await act(async () => {
      harness.bootstrap!.setTemplateId("basic" as never);
      harness.bootstrap!.setPlatform("ios" as never);
      harness.bootstrap!.replaceDraft(restored as never);
      harness.bootstrap!.setInitialLoadState({ status: "ready" } as never);
    });
    expect(quickProps().selections[iosBubble.id]).toBe(`${iosBubble.id}:upload:restored`);
  });
});
