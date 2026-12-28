import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { FriendsScreenPreview } from "@/components/template/TemplatePreviewScenes";
import { previewLabels } from "@/lib/theme/systemTemplates/previewScreenData";
import type { TemplatePreviewVisual } from "@/lib/theme/systemTemplates/preview";

describe("FriendsScreenPreview 상단 칩", () => {
  function chipStyles(platform: "android" | "ios") {
    const visual = { platform, titleColor: "#123456", mainBackgroundColor: "#ABCDEF" } as TemplatePreviewVisual;
    const view = render(<FriendsScreenPreview visual={visual} />);
    // 칩은 같은 라벨의 하단 탭보다 먼저 그려진다.
    const styles = [previewLabels.friends, previewLabels.recommend].map((label) => screen.getAllByText(label)[0].style.backgroundColor);
    view.unmount();
    return styles;
  }

  it("Android만 칩 배경을 고정하고 iOS는 테마 색을 따른다", () => {
    expect(chipStyles("android")).toEqual(["#191919", "#F5F5F5"]);
    expect(chipStyles("ios")).toEqual(["#123456", ""]);
  });
});
