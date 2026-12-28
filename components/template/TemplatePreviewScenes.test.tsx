import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ChatsScreenPreview, FriendsScreenPreview } from "@/components/template/TemplatePreviewScenes";
import { previewLabels } from "@/lib/theme/systemTemplates/previewScreenData";
import type { TemplatePreviewVisual } from "@/lib/theme/systemTemplates/preview";

describe("FriendsScreenPreview 상단 칩", () => {
  function chipStyles(platform: "android" | "ios") {
    const visual = { platform, titleColor: "#123456", mainHeaderForegroundColor: "#654321", mainBackgroundColor: "#ABCDEF" } as TemplatePreviewVisual;
    const view = render(<FriendsScreenPreview visual={visual} />);
    // 칩은 같은 라벨의 하단 탭보다 먼저 그려진다.
    const styles = [previewLabels.friends, previewLabels.recommend].map((label) => {
      const { backgroundColor, color } = screen.getAllByText(label)[0].style;
      return { backgroundColor, color };
    });
    view.unmount();
    return styles;
  }

  it.each([
    ["android", "#123456"],
    ["ios", "#654321"],
  ] as const)("%s 칩은 고정 배경을 쓰고 비선택 글자색은 %s이다", (platform, unselectedColor) => {
    expect(chipStyles(platform)).toEqual([
      { backgroundColor: "#191919", color: "#ABCDEF" },
      { backgroundColor: "#F5F5F5", color: unselectedColor },
    ]);
  });
});

describe("상단 헤더(편집기 프리뷰·실기기와 같은 색)", () => {
  const colors = { titleColor: "#AA0001", mainHeaderForegroundColor: "#AA0002", mainBackgroundColor: "#AA0003", mainHeaderColor: "#AA0004" };

  function header(Screen: typeof FriendsScreenPreview, platform: "android" | "ios") {
    const { container } = render(<Screen visual={{ platform, ...colors } as TemplatePreviewVisual} />);
    const element = container.firstElementChild!.firstElementChild as HTMLElement;
    const title = element.querySelector("strong")!;
    const icon = element.querySelector("svg")!;
    const colorOf = (node: Element) => (node.closest<HTMLElement>('[style*="color"]'))!.style.color;
    return { background: element.style.backgroundColor, title: colorOf(title), icon: colorOf(icon) };
  }

  it.each([
    ["친구", FriendsScreenPreview, "ios", colors.titleColor, colors.titleColor],
    ["친구", FriendsScreenPreview, "android", colors.mainHeaderForegroundColor, colors.mainHeaderForegroundColor],
    ["채팅", ChatsScreenPreview, "ios", colors.mainHeaderForegroundColor, colors.titleColor],
    ["채팅", ChatsScreenPreview, "android", colors.mainHeaderForegroundColor, colors.mainHeaderForegroundColor],
  ] as const)("%s 화면(%#)은 헤더 배경 없이 메인 배경이 비친다", (_, Screen, platform, title, icon) => {
    expect(header(Screen, platform)).toEqual({ background: "", title, icon });
  });
});
