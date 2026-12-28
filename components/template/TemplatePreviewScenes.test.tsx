import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { FriendsScreenPreview } from "@/components/template/TemplatePreviewScenes";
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
