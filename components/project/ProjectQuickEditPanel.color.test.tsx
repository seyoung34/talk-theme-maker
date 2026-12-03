import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ProjectQuickEditPanel } from "./ProjectQuickEditPanel";
import { getThemeSlots, getThemeTemplate } from "@/lib/theme/templates";
import { getInitialSlotCandidateSelections } from "@/lib/theme/project/state";

const slots = getThemeSlots("android");
const template = getThemeTemplate("basic");
const slot = slots.find((item) => item.autoColorRecipe)!;

function renderPanel(isAutoColor: boolean) {
  const onColorChange = vi.fn();
  const onApplyAutoColor = vi.fn();
  const onApplyAutoColorToAll = vi.fn();
  const view = render(<ProjectQuickEditPanel
    slot={slot} slots={slots} uploads={{}} colors={{}} selections={getInitialSlotCandidateSelections(slots, "basic", template)}
    adminAssets={[]} hasMoreAdminAssets={false} isLoadingAdminAssets={false} allowTemplateAssetRemoval={false}
    templateId="basic" template={template} platform="android" selectedBubbleSlot={null}
    fileInputRefs={{ current: {} }} onUpload={vi.fn()} onRemoveUpload={vi.fn()} onEditedUpload={vi.fn()}
    onColorChange={onColorChange} onUnlinkColor={vi.fn()} imageColorPalette={null} imageColorPaletteError={null}
    recommendedColor="#123456" isAutoColor={isAutoColor} canApplyAutoColor canApplyAutoColorToAll
    autoColorSummary={{ linked: 1, total: 3 }} onApplyAutoColor={onApplyAutoColor} onApplyAutoColorToAll={onApplyAutoColorToAll}
    onSelectCandidate={vi.fn()} onSelectAdminAsset={vi.fn()} onLoadMoreAdminAssets={vi.fn()}
    onGeometryChange={vi.fn()} onMarkersChange={vi.fn()} onInsetsChange={vi.fn()} onStretchChange={vi.fn()}
    onFlipXChange={vi.fn()} candidateOpen={false} onToggleCandidates={vi.fn()} onOpenBubbleBuilder={vi.fn()} onCopyBubbleToPair={vi.fn()}
  />);
  return { ...view, onColorChange, onApplyAutoColor, onApplyAutoColorToAll };
}

afterEach(cleanup);

it("자동 상태에서 팔레트와 고급 조작은 현재 색을 직접 지정한다", () => {
  const { onColorChange } = renderPanel(true);
  expect(screen.getByRole("radio", { name: "자동" })).toHaveAttribute("aria-checked", "true");
  expect(screen.queryByRole("button", { name: "색상 피커" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "고급 ▾" }));
  expect(onColorChange).toHaveBeenCalledWith(slot, expect.any(String));
  const swatch = screen.getAllByRole("button").find((button) => /^#[0-9A-F]{6}$/.test(button.getAttribute("aria-label") ?? ""));
  expect(swatch).toBeTruthy();
  fireEvent.click(swatch!);
  expect(onColorChange).toHaveBeenCalledTimes(2);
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
