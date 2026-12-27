import { type MutableRefObject } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MobileQuickEditPanel } from "@/components/project/MobileQuickEditPanel";
import { getDerivedColorLink } from "@/components/project/projectModel";
import { getBackgroundSourcePair } from "@/components/project/projectImporterHelpers";
import type { AdminAssetCandidate } from "@/lib/theme/adminAssets";
import { disabledImageCandidateId, getInitialSlotCandidateSelections } from "@/lib/theme/project/state";
import { getThemeSlots, getThemeTemplate } from "@/lib/theme/templates";

vi.mock("@/components/project/slot-editor/LazyBubbleEditor", () => ({ LazyMobileBubbleEditor: () => <div data-testid="bubble-editor" /> }));

/**
 * 추천 에셋은 24개씩 커서로 끊어 온다. 모바일 패널에는 커서를 소비할 UI가 없어서
 * 첫 페이지 밖의 후보에 **도달할 방법이 아예 없었다** — 데스크탑에만 "더 보기"가 있었다.
 *
 * 그래서 "타일이 그려지는가"보다 **표시 모드 3개 전부에서 그려지는가**가 핵심이다.
 * 모드마다 렌더링 분기가 따로라 한 곳만 고치면 나머지에서 조용히 빠진다.
 */
const slots = getThemeSlots("android");
const template = getThemeTemplate("basic");
const selections = getInitialSlotCandidateSelections(slots, "basic", template);
const tabIconSlot = slots.find((slot) => slot.role === "tab_icon_friends")!;
const bubbleSlot = slots.find((slot) => slot.editableInBubbleEditor)!;

function adminAssetsFor(slotRole: string, count: number): Array<AdminAssetCandidate & { previewUrl?: string }> {
  return Array.from({ length: count }, (_, index) => ({
    id: `asset-${index}`,
    slotRole,
    platform: "android",
    title: `에셋 ${index}`,
    tags: [],
    fileName: `asset-${index}.png`,
    mimeType: "image/png",
    storagePath: `admin-assets/asset-${index}/image.png`,
    previewUrl: `https://cdn.example.com/asset-${index}.webp`,
    createdAt: 0,
    updatedAt: 0,
    enabled: true,
  })) as Array<AdminAssetCandidate & { previewUrl?: string }>;
}

type Overrides = {
  onOpenBubbleColor?: () => void;
  showBubbleEditor?: boolean;
  pairedBubbleSlot?: typeof tabIconSlot;
  slot?: typeof tabIconSlot;
  hasMoreAdminAssets?: boolean;
  isLoadingAdminAssets?: boolean;
  candidateGridExpanded?: boolean;
  onLoadMoreAdminAssets?: () => void;
  adminAssets?: Array<AdminAssetCandidate & { previewUrl?: string }>;
  colors?: Record<string, string>;
  onColorChange?: (slot: typeof tabIconSlot, value: string) => void;
  isAutoColor?: boolean;
  recommendedColor?: string;
  autoColorSummary?: { linked: number; total: number };
  onApplyAutoColor?: () => void;
  onUnlinkColor?: (slot: typeof tabIconSlot) => void;
  canApplyAutoColor?: boolean;
  selections?: typeof selections;
};

function panelElement(overrides: Overrides, onLoadMoreAdminAssets: () => void) {
  return (
    <MobileQuickEditPanel
      onOpenBubbleColor={overrides.onOpenBubbleColor}
      slot={overrides.slot ?? tabIconSlot}
      slots={slots}
      paletteContext={{ slots: slots, uploads: {}, selections: overrides.selections ?? selections, colors: overrides.colors ?? {}, templateId: "basic", template, imageBackedRoles: [] } as never}
      onApplyTone={vi.fn()}
      uploads={{}}
      colors={overrides.colors ?? {}}
      selections={overrides.selections ?? selections}
      adminAssets={overrides.adminAssets ?? []}
      hasMoreAdminAssets={overrides.hasMoreAdminAssets ?? true}
      isLoadingAdminAssets={overrides.isLoadingAdminAssets ?? false}
      onLoadMoreAdminAssets={onLoadMoreAdminAssets}
      allowTemplateAssetRemoval={false}
      templateId="basic"
      template={template}
      platform="android"
      selectedBubbleSlot={overrides.showBubbleEditor ? "mine" as NonNullable<React.ComponentProps<typeof MobileQuickEditPanel>["selectedBubbleSlot"]> : null}
      pairedBubbleSlot={overrides.pairedBubbleSlot}
      isAutoColor={overrides.isAutoColor ?? false}
      canApplyAutoColor={overrides.canApplyAutoColor ?? true}
      canApplyAutoColorToAll
      recommendedColor={overrides.recommendedColor}
      autoColorSummary={overrides.autoColorSummary ?? { linked: 0, total: 0 }}
      fileInputRefs={{ current: {} } satisfies MutableRefObject<Record<string, HTMLInputElement | null>>}
      onUpload={vi.fn()}
      onEditedUpload={vi.fn()}
      onRemoveUpload={vi.fn()}
      onColorChange={overrides.onColorChange ?? vi.fn()}
      onUnlinkColor={overrides.onUnlinkColor ?? vi.fn()}
      onSelectCandidate={vi.fn()}
      onSelectAdminAsset={vi.fn()}
      onApplyAutoColor={overrides.onApplyAutoColor ?? vi.fn()}
      onApplyAutoColorToAll={vi.fn()}
      onGeometryChange={vi.fn()}
      onFlipXChange={vi.fn()}
      onOpenBubbleBuilder={vi.fn()}
      onCopyBubbleToPair={vi.fn()}
      candidateGridExpanded={overrides.candidateGridExpanded ?? false}
      onToggleCandidateGrid={vi.fn()}
    />
  );
}

function renderPanel(overrides: Overrides = {}) {
  const onLoadMoreAdminAssets = overrides.onLoadMoreAdminAssets ?? vi.fn();
  const view = render(panelElement(overrides, onLoadMoreAdminAssets));
  return {
    onLoadMoreAdminAssets,
    rerender: (next: Overrides) => view.rerender(panelElement({ ...overrides, ...next }, onLoadMoreAdminAssets)),
  };
}

it("groups builder, copy and color before the editor", () => {
  const onOpenBubbleColor = vi.fn();
  renderPanel({ slot: bubbleSlot, showBubbleEditor: true, pairedBubbleSlot: bubbleSlot, onOpenBubbleColor });
  const builder = screen.getByRole("button", { name: "나만의 말풍선 만들기" });
  const copy = screen.getByRole("button", { name: "같은 말풍선 적용" });
  const editor = screen.getByTestId("bubble-editor");
  const color = screen.getByRole("button", { name: "말풍선 색" });
  const group = screen.getByRole("group", { name: "말풍선 작업" });
  expect(Array.from(group.querySelectorAll("button"))).toEqual([builder, copy, color]);
  expect(group.compareDocumentPosition(editor) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  fireEvent.click(color);
  expect(onOpenBubbleColor).toHaveBeenCalledOnce();
  cleanup();
});

it.each(slots.filter((slot) => slot.kind !== "color" && getBackgroundSourcePair(slot, slots)).map((slot) => [slot.role, slot] as const))("%s 배경 설정에서 색상 모드에는 펼침 버튼을 비활성화한다", (_role, slot) => {
  const imageSelections = { ...selections };
  delete imageSelections[slot.id];
  const { rerender } = renderPanel({ slot, selections: imageSelections });
  expect(screen.getByRole("group", { name: "배경 설정 방식" }).parentElement?.textContent).toContain(slot.label);
  expect(screen.getByRole("group", { name: "배경 설정 방식" }).parentElement).toContainElement(screen.getByRole("button", { name: "후보 펼쳐 보기" }));
  rerender({ selections: { ...selections, [slot.id]: disabledImageCandidateId } });
  expect(screen.getByRole("button", { name: "색상" }).getAttribute("aria-pressed")).toBe("true");
  expect(screen.getByRole("button", { name: "후보 펼쳐 보기" })).toBeDisabled();
  cleanup();
});

it("이미지 전용 슬롯의 펼침 버튼은 제목 행에 있다", () => {
  renderPanel({ slot: tabIconSlot });
  const button = screen.getByRole("button", { name: "후보 펼쳐 보기" });
  expect(button.parentElement?.parentElement?.textContent).toContain(tabIconSlot.label);
  expect(button).toBeEnabled();
  cleanup();
});

const loadMoreTile = () => screen.queryByRole("button", { name: "추천 에셋 더 보기" });
it("keeps partial hex edits local and commits only a complete RGB code", () => {
  const slot = slots.find((item) => item.kind === "color")!;
  const onColorChange = vi.fn();
  renderPanel({ slot, onColorChange });
  const input = screen.getByRole("textbox", { name: "색상 코드" });
  fireEvent.change(input, { target: { value: "#12" } });
  expect(input).toHaveValue("#12");
  expect(onColorChange).not.toHaveBeenCalled();
  fireEvent.blur(input);
  expect(input).not.toHaveValue("#12");
  fireEvent.change(input, { target: { value: "#123456" } });
  fireEvent.keyDown(input, { key: "Enter" });
  expect(onColorChange).toHaveBeenCalledWith(slot, expect.stringMatching(/123456$/));
  expect(input).toHaveClass("text-base", "lg:text-sm");
  cleanup();
});
const currentPagerLabel = () => screen.getByText(/^후보 \d+\/\d+ 페이지$/).textContent;

it("자동 맞춤 상태에 따라 추천색과 전체 버튼을 표시한다", () => {
  const slot = slots.find((item) => item.autoColorRecipe)!;
  const { rerender } = renderPanel({ slot, isAutoColor: false, recommendedColor: "#123456", autoColorSummary: { linked: 2, total: 5 } });
  expect(screen.getByRole("switch", { name: /자동 조정/ })).toHaveAttribute("aria-checked", "false");
  expect(screen.getByText("#123456")).toBeTruthy();
  expect(screen.getByRole("button", { name: /끊긴 3곳 모두 맞추기/ })).toBeTruthy();
  rerender({ isAutoColor: true, autoColorSummary: { linked: 5, total: 5 } });
  expect(screen.getByRole("switch", { name: /자동 조정/ })).toHaveAttribute("aria-checked", "true");
  expect(screen.queryByText("#123456")).toBeNull();
  expect(screen.getByRole("switch")).toBeEnabled();
  expect(screen.queryByRole("button", { name: /끊긴/ })).toBeNull();
  expect(screen.getByText("모두 자동으로 맞춰지는 중")).toBeTruthy();
  cleanup();
});

it("스위치로 자동을 켜고 끌 때 현재 색을 직접 색으로 보존한다", async () => {
  const slot = slots.find((item) => item.autoColorRecipe)!;
  const onApplyAutoColor = vi.fn();
  const onColorChange = vi.fn();
  const { rerender } = renderPanel({ slot, onApplyAutoColor, onColorChange });
  await userEvent.click(screen.getByRole("switch"));
  expect(onApplyAutoColor).toHaveBeenCalledTimes(1);
  rerender({ isAutoColor: true, canApplyAutoColor: false, colors: { [slot.id]: "#80123456" } });
  await userEvent.click(screen.getByRole("switch"));
  expect(onColorChange).toHaveBeenCalledWith(slot, "#80123456");
  rerender({ isAutoColor: false, canApplyAutoColor: false });
  expect(screen.getByRole("switch")).toBeDisabled();
  cleanup();
});

it("팔레트 선택은 슬롯의 알파를 유지하고 RGB만 바꾼다", () => {
  const slot = slots.find((item) => item.role === "chat_background_color")!;
  const title = slots.find((item) => item.role === "main_title_color")!;
  const onColorChange = vi.fn();
  renderPanel({ slot, colors: { [slot.id]: "#80111111", [title.id]: "#40123456" }, onColorChange });

  fireEvent.click(screen.getByRole("button", { name: "#123456" }));
  expect(onColorChange).toHaveBeenCalledWith(slot, "#80123456");
  cleanup();
});

it("기준 색 연동 스위치는 직접 색을 고정한 뒤 같은 기준으로 복원한다", async () => {
  const slot = slots.find((item) => getDerivedColorLink(item, {}, selections, "basic", template, slots))!;
  const onColorChange = vi.fn();
  const onUnlinkColor = vi.fn();
  const { rerender } = renderPanel({ slot, onColorChange, onUnlinkColor });
  expect(screen.getByRole("switch")).toHaveAttribute("aria-checked", "true");
  await userEvent.click(screen.getByRole("switch"));
  expect(onColorChange).toHaveBeenCalledWith(slot, expect.stringMatching(/^#/));
  rerender({ colors: { [slot.id]: "#123456" } });
  expect(screen.getByRole("switch")).toHaveAttribute("aria-checked", "false");
  await userEvent.click(screen.getByRole("switch"));
  expect(onUnlinkColor).toHaveBeenCalledWith(slot);
  cleanup();
});

it("내 테마와 무채색 탭에서 선택해도 알파를 보존한다", () => {
  const slot = slots.find((item) => item.role === "chat_background_color")!;
  const onColorChange = vi.fn();
  renderPanel({ slot, colors: { [slot.id]: "#80123456" }, onColorChange });
  for (const tab of ["내 테마", "무채색"]) {
    fireEvent.click(screen.getByRole("button", { name: tab }));
    const swatch = screen.getAllByRole("button").find((button) => /^#[0-9A-F]{6}$/.test(button.getAttribute("aria-label") ?? ""))!;
    const color = swatch.getAttribute("aria-label")!;
    fireEvent.click(swatch);
    expect(onColorChange).toHaveBeenLastCalledWith(slot, `#80${color.slice(1)}`);
  }
  cleanup();
});

/** happy-dom은 레이아웃이 없어 clientWidth가 0이다. 페이저의 스크롤 핸들러가 폭으로 나눈다. */
function swipeToPage(page: number, pageWidth = 320) {
  const pager = screen.getByLabelText("말풍선 후보 페이지");
  Object.defineProperty(pager, "clientWidth", { configurable: true, value: pageWidth });
  pager.scrollLeft = pageWidth * page;
  fireEvent.scroll(pager);
}

describe("MobileQuickEditPanel 추천 에셋 더 보기", () => {
  afterEach(cleanup);

  it("다음 커서가 없으면 타일을 그리지 않는다", () => {
    renderPanel({ hasMoreAdminAssets: false });
    expect(loadMoreTile()).toBeNull();
  });

  it("축소 모드에서 타일을 누르면 다음 페이지를 요청한다", async () => {
    const user = userEvent.setup();
    const { onLoadMoreAdminAssets } = renderPanel({ candidateGridExpanded: false });

    await user.click(loadMoreTile()!);

    expect(onLoadMoreAdminAssets).toHaveBeenCalledTimes(1);
  });

  it("펼침 그리드 모드에서도 타일이 남아 있다", () => {
    renderPanel({ candidateGridExpanded: true });
    expect(loadMoreTile()).not.toBeNull();
  });

  it("말풍선 페이저 모드에서도 타일이 남아 있다", () => {
    // 말풍선만 가로 페이저를 쓴다. 페이저는 항목 배열을 페이지로 자르므로,
    // 타일을 배열에 넣지 않으면 여기서만 조용히 사라진다.
    expect(bubbleSlot.editableInBubbleEditor).toBe(true);
    renderPanel({ slot: bubbleSlot, candidateGridExpanded: true });
    expect(loadMoreTile()).not.toBeNull();
  });

  it("불러오는 중에는 중복 요청을 막는다", async () => {
    const user = userEvent.setup();
    const { onLoadMoreAdminAssets } = renderPanel({ isLoadingAdminAssets: true });

    const tile = loadMoreTile()!;
    expect(tile).toBeDisabled();
    await user.click(tile);

    expect(onLoadMoreAdminAssets).not.toHaveBeenCalled();
  });

  /**
   * 마지막 페이지에서 타일을 누르면 방금 받아온 후보가 그 자리부터 채워진다. 보고 있던
   * 페이지를 지켜야 새 후보가 바로 보인다. 페이지 수를 이펙트 deps에 두면 후보가 늘 때마다
   * 선택 후보 페이지로 튕겨서, 사용자가 다시 끝까지 넘겨야 했다.
   */
  it("더 불러와 페이지 수가 늘어도 보고 있던 페이지를 지킨다", () => {
    const { rerender } = renderPanel({
      slot: bubbleSlot,
      candidateGridExpanded: true,
      adminAssets: adminAssetsFor(bubbleSlot.role, 40),
    });

    swipeToPage(2);
    const beforeLoad = currentPagerLabel();
    expect(beforeLoad).toMatch(/^후보 3\//);

    rerender({ adminAssets: adminAssetsFor(bubbleSlot.role, 80) });

    expect(currentPagerLabel()).toMatch(/^후보 3\//);
  });
});

describe("initial asset loading", () => {
  afterEach(cleanup);
  it("announces initial loading even when no more-page cursor exists", () => {
    const { rerender } = renderPanel({ isLoadingAdminAssets: true, hasMoreAdminAssets: false });
    expect(screen.getByRole("status").getAttribute("aria-busy")).toBe("true");
    expect(screen.getByText("추천 이미지 불러오는 중")).toBeTruthy();
    rerender({ isLoadingAdminAssets: false, hasMoreAdminAssets: false });
    expect(screen.queryByText("추천 이미지 불러오는 중")).toBeNull();
  });

  it("keeps existing recommendations visible during pagination without an initial loader", () => {
    renderPanel({ isLoadingAdminAssets: true, adminAssets: adminAssetsFor(tabIconSlot.role, 1) });
    expect(screen.queryByText("추천 이미지 불러오는 중")).toBeNull();
    expect(screen.getByRole("button", { name: "추천 에셋 더 보기" }).hasAttribute("disabled")).toBe(true);
  });
});

it.each(["theme_icon", "tab_background_image"])("renders an empty recommended picker for %s", (role) => {
  renderPanel({ slot: slots.find((slot) => slot.role === role)!, adminAssets: [], hasMoreAdminAssets: false, isLoadingAdminAssets: false });
  // 기본 템플릿은 배경 이미지를 꺼 두므로 배경 슬롯은 색상 모드로 시작한다.
  if (role === "tab_background_image") fireEvent.click(screen.getByRole("button", { name: "이미지" }));
  expect(loadMoreTile()).toBeNull();
  expect(screen.getByRole("button", { name: "업로드" })).toBeEnabled();
});

describe("background source controls", () => {
  beforeEach(cleanup);
  afterEach(cleanup);
  type PanelProps = React.ComponentProps<typeof MobileQuickEditPanel>;
  const pairImage = () => slots.find((slot) => slot.role === "chat_background")!;
  /** 기본 템플릿은 배경 이미지를 꺼 둔다. 이미지 모드를 보려면 후보 하나를 선택한 상태로 시작해야 한다. */
  const imageOnProps = (overrides: Overrides, extra: Partial<PanelProps> = {}) => {
    const image = overrides.slot ?? pairImage();
    const upload = { id: `${image.id}-upload`, file: new File(["x"], "bg.png", { type: "image/png" }), source: "user" as const };
    const base = (panelElement({ ...overrides, slot: image }, vi.fn()) as React.ReactElement<PanelProps>).props;
    return { ...base, uploads: { [image.id]: [upload] }, selections: { ...selections, [image.id]: upload.id }, ...extra };
  };

  it("펼쳐 보기는 전환 바 옆에 고정되고 색상 모드에서는 비활성이다", async () => {
    const user = userEvent.setup();
    const props = imageOnProps({});
    const onSelectCandidate = vi.fn();
    const view = render(<MobileQuickEditPanel {...props} onSelectCandidate={onSelectCandidate} />);
    const expand = screen.getByRole("button", { name: "후보 펼쳐 보기" });
    expect(expand).toBeEnabled();
    // 헤더에 중복해서 두지 않는다.
    expect(screen.getAllByRole("button", { name: "후보 펼쳐 보기" })).toHaveLength(1);

    await user.click(screen.getByRole("button", { name: "색상" }));
    expect(onSelectCandidate).toHaveBeenCalledWith(pairImage(), disabledImageCandidateId);
    // 선택이 반영되면(부모가 이미지를 끈 뒤) 색상 모드가 된다.
    view.rerender(<MobileQuickEditPanel {...props} onSelectCandidate={onSelectCandidate} selections={{ ...props.selections, [pairImage().id]: disabledImageCandidateId }} />);
    expect(screen.getByRole("button", { name: "후보 펼쳐 보기" })).toBeDisabled();
  });

  it("색상 모드의 자동 맞춤은 색상 슬롯 기준 상태를 쓴다", async () => {
    const user = userEvent.setup();
    const image = pairImage();
    const onApplyAutoColor = vi.fn();
    const pairApply = vi.fn();
    render(
      <MobileQuickEditPanel
        {...imageOnProps({ onApplyAutoColor }, { pairColorState: { isAutoColor: false, canApplyAutoColor: true, onApplyAutoColor: pairApply } })}
        selections={{ ...selections, [image.id]: disabledImageCandidateId }}
      />,
    );
    await user.click(screen.getByRole("switch"));
    expect(pairApply).toHaveBeenCalledOnce();
    expect(onApplyAutoColor).not.toHaveBeenCalled();
  });
});
