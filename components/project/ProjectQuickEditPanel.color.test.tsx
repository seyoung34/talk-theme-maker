import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ProjectQuickEditPanel } from "./ProjectQuickEditPanel";
import { getThemeSlots, getThemeTemplate } from "@/lib/theme/templates";
import { disabledImageCandidateId, getInitialSlotCandidateSelections } from "@/lib/theme/project/state";

const template = getThemeTemplate("basic");

function renderPanel(isAutoColor: boolean, platform: "android" | "ios" = "android", role?: string) {
  const platformSlots = getThemeSlots(platform);
  const platformSlot = platformSlots.find((item) => role ? item.role === role : item.autoColorRecipe)!;
  const onSelectCandidate = vi.fn();
  const onColorChange = vi.fn();
  const onApplyTone = vi.fn();
  const onApplyAutoColor = vi.fn();
  const onApplyAutoColorToAll = vi.fn();
  const view = render(<ProjectQuickEditPanel
    slot={platformSlot} slots={platformSlots} uploads={{}} colors={{}} selections={getInitialSlotCandidateSelections(platformSlots, "basic", template)}
    adminAssets={[]} hasMoreAdminAssets={false} isLoadingAdminAssets={false} allowTemplateAssetRemoval={false}
    templateId="basic" template={template} platform={platform} selectedBubbleSlot={null}
    fileInputRefs={{ current: {} }} onUpload={vi.fn()} onRemoveUpload={vi.fn()} onEditedUpload={vi.fn()}
    paletteContext={{ slots: platformSlots, uploads: {}, selections: {}, colors: {}, templateId: "basic", template, imageBackedRoles: [] } as never} onApplyTone={onApplyTone}
    onColorChange={onColorChange} onUnlinkColor={vi.fn()} imageColorPalette={null} imageColorPaletteError={null}
    recommendedColor="#123456" isAutoColor={isAutoColor} canApplyAutoColor canApplyAutoColorToAll
    autoColorSummary={{ linked: 1, total: 3 }} onApplyAutoColor={onApplyAutoColor} onApplyAutoColorToAll={onApplyAutoColorToAll}
    onSelectCandidate={onSelectCandidate} onSelectAdminAsset={vi.fn()} onLoadMoreAdminAssets={vi.fn()}
    onGeometryChange={vi.fn()}
    onFlipXChange={vi.fn()} candidateOpen={false} onToggleCandidates={vi.fn()} onOpenBubbleBuilder={vi.fn()} onCopyBubbleToPair={vi.fn()}
  />);
  return { onSelectCandidate, ...view, slot: platformSlot, onColorChange, onApplyTone, onApplyAutoColor, onApplyAutoColorToAll };
}

afterEach(cleanup);

it("자동 상태에서도 모든 색상 컨트롤이 바로 보이며 조작 시 현재 색을 직접 지정한다", () => {
  const { slot: targetSlot, onColorChange, onApplyTone } = renderPanel(true);
  expect(screen.getByRole("radio", { name: "자동" })).toHaveAttribute("aria-checked", "true");
  expect(screen.queryByRole("button", { name: "색상 피커" })).toBeNull();
  expect(screen.queryByRole("button", { name: "고급 ▾" })).toBeNull();

  expect(screen.getByRole("textbox", { name: `${targetSlot.label} 색상 코드` })).toBeTruthy();
  expect(screen.getByRole("slider", { name: `${targetSlot.label} 투명도` })).toBeTruthy();
  expect(screen.getByRole("spinbutton", { name: `${targetSlot.label} 투명도 퍼센트` })).toBeTruthy();

  fireEvent.click(screen.getByRole("button", { name: `${targetSlot.label} 색상 선택 열기` }));
  // 피커를 여는 것만으로는 자동이 풀리지 않는다.
  expect(onColorChange).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: `${targetSlot.label} 색상 선택 열기` }));

  const swatch = screen.getAllByRole("button").find((button) => /^#[0-9A-F]{6}$/.test(button.getAttribute("aria-label") ?? ""));
  expect(swatch).toBeTruthy();

  fireEvent.click(swatch!);
  expect(onColorChange).toHaveBeenCalledOnce();
  expect(onApplyTone).not.toHaveBeenCalled();
});

it("직접 상태에서 자동 복귀와 전체 맞춤을 실행한다", () => {
  const { onApplyAutoColor, onApplyAutoColorToAll } = renderPanel(false);
  expect(screen.getByRole("radio", { name: "직접" })).toHaveAttribute("aria-checked", "true");
  expect(screen.getByText(/추천색.*#123456/)).toBeTruthy();
  fireEvent.click(screen.getByRole("radio", { name: "자동" }));
  fireEvent.click(screen.getByRole("button", { name: "자동 해제된 2곳 모두 맞추기 →" }));
  expect(onApplyAutoColor).toHaveBeenCalledOnce();
  expect(onApplyAutoColorToAll).toHaveBeenCalledOnce();
});

// @good-test 2026-12-04 로컬: components/project/projectImporterHelpers.ts의 실수를 잡아냈다.
it("투명도 미지원 플랫폼에서는 투명도 슬라이더를 숨긴다", () => {
  const { slot: iosSlot } = renderPanel(false, "ios");
  expect(screen.getByRole("textbox", { name: `${iosSlot.label} 색상 코드` })).toBeTruthy();
  expect(screen.queryByRole("slider", { name: `${iosSlot.label} 투명도` })).toBeNull();
  expect(screen.queryByRole("spinbutton", { name: `${iosSlot.label} 투명도 퍼센트` })).toBeNull();
});

it.each(["android", "ios"] as const)("desktop background toggle disables all four images on %s", platform => {
 for (const role of ["main_background", "chat_background", "passcode_background", "tab_background_image"]) {
  const { onSelectCandidate, slot } = renderPanel(false, platform, role);
  expect(screen.queryByRole("button", { name: /이미지 사용 안 함/ })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "색상" }));
  expect(onSelectCandidate).toHaveBeenCalledWith(slot, disabledImageCandidateId);
  fireEvent.click(screen.getByRole("button", { name: "이미지" }));
  expect(screen.getByRole("button", { name: "이미지" })).toHaveAttribute("aria-pressed", "true");
  cleanup();
 }
});

it("keeps iOS header color editing independent from the main background image", () => {
  const { onSelectCandidate, onColorChange, slot } = renderPanel(false, "ios", "main_background_color");
  expect(screen.queryByRole("button", { name: "색상" })).toBeNull();
  fireEvent.change(screen.getByRole("textbox", { name: `${slot.label} 색상 코드` }), { target: { value: "#112233" } });
  expect(onColorChange).toHaveBeenCalledWith(slot, expect.any(String));
  expect(onSelectCandidate).not.toHaveBeenCalled();
});

it("desktop background color mode renders the desktop ColorEditor, not the mobile controls", () => {
  const { slot } = renderPanel(false, "android", "chat_background");
  fireEvent.click(screen.getByRole("button", { name: "색상" }));
  const colorSlot = getThemeSlots("android").find((item) => item.role === "chat_background_color")!;
  expect(screen.getByRole("heading", { name: colorSlot.label })).toBeTruthy();
  expect(screen.getByRole("radiogroup", { name: `${colorSlot.label} 색상 모드` })).toBeTruthy();
  expect(screen.getByRole("spinbutton", { name: `${colorSlot.label} 투명도 퍼센트` })).toBeTruthy();
  expect(screen.queryByRole("switch")).toBeNull();
  expect(slot.role).toBe("chat_background");
});

it("background color mode reads auto-color state of the color slot, not of the image slot", () => {
  const platformSlots = getThemeSlots("android");
  const image = platformSlots.find((item) => item.role === "chat_background")!;
  const color = platformSlots.find((item) => item.role === "chat_background_color")!;
  const onApplyAutoColor = vi.fn();
  const pairApply = vi.fn();
  render(<ProjectQuickEditPanel
    slot={image} slots={platformSlots} uploads={{}} colors={{}} selections={{ ...getInitialSlotCandidateSelections(platformSlots, "basic", template), [image.id]: disabledImageCandidateId }}
    adminAssets={[]} hasMoreAdminAssets={false} isLoadingAdminAssets={false} allowTemplateAssetRemoval={false}
    templateId="basic" template={template} platform="android" selectedBubbleSlot={null}
    fileInputRefs={{ current: {} }} onUpload={vi.fn()} onRemoveUpload={vi.fn()} onEditedUpload={vi.fn()}
    paletteContext={{ slots: platformSlots, uploads: {}, selections: {}, colors: {}, templateId: "basic", template, imageBackedRoles: [] } as never} onApplyTone={vi.fn()}
    onColorChange={vi.fn()} onUnlinkColor={vi.fn()} imageColorPalette={null} imageColorPaletteError={null}
    isAutoColor={false} canApplyAutoColor={false} canApplyAutoColorToAll
    onApplyAutoColor={onApplyAutoColor}
    pairColorState={{ isAutoColor: false, canApplyAutoColor: true, recommendedColor: "#654321", onApplyAutoColor: pairApply }}
    autoColorSummary={{ linked: 0, total: 1 }} onApplyAutoColorToAll={vi.fn()}
    onSelectCandidate={vi.fn()} onSelectAdminAsset={vi.fn()} onLoadMoreAdminAssets={vi.fn()}
    onGeometryChange={vi.fn()}
    onFlipXChange={vi.fn()} candidateOpen={false} onToggleCandidates={vi.fn()} onOpenBubbleBuilder={vi.fn()} onCopyBubbleToPair={vi.fn()}
  />);
  expect(screen.getByRole("radiogroup", { name: `${color.label} 색상 모드` })).toBeTruthy();
  expect(screen.getByText(/추천색.*#654321/)).toBeTruthy();
  fireEvent.click(screen.getByRole("radio", { name: "자동" }));
  expect(pairApply).toHaveBeenCalledOnce();
  expect(onApplyAutoColor).not.toHaveBeenCalled();
});
