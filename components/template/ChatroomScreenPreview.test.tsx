import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { UserTemplateRecord } from "@/lib/theme/userTemplates";

const bubbles = vi.hoisted(() => [] as Array<Record<string, unknown>>);
vi.mock("@/components/preview/BubbleCanvasPreview", () => ({ default: (props: Record<string, unknown>) => { bubbles.push(props); return <canvas />; } }));
import ChatroomScreenPreview from "./ChatroomScreenPreview";
import { createRecordPreviewVisual, emptyPreviewRecord } from "./userTemplateVisual";

afterEach(() => { cleanup(); bubbles.length = 0; });

const file = (name: string) => new File(["x"], name, { type: "image/png" });
const record: UserTemplateRecord = {
  ...emptyPreviewRecord("android"),
  colors: { "android-chat-background-color": "#ffffff" },
  uploads: {
    "android-bubble-me-1": [{ id: "me1", file: file("mine.9.png") }],
    "android-bubble-me-2": [{ id: "me2", file: file("mine-2.9.png") }],
    "android-bubble-you-2": [{ id: "you2", file: file("yours-2.png") }],
  },
  candidateSelections: { "android-bubble-me-1": "me1", "android-bubble-me-2": "me2", "android-bubble-you-2": "you2" },
  bubbleEdits: { geometry: {}, markers: {}, insets: {}, stretch: {}, flipX: { "android-bubble-me-2": true } },
};
const urls = { me1: "blob:me1", me2: "blob:me2", you2: "blob:you2" };

describe("모달 채팅방", () => {
  it("업로드한 말풍선 네 종류의 파일명과 반전을 렌더러에 넘긴다", () => {
    render(<ChatroomScreenPreview visual={createRecordPreviewVisual(record, urls)} />);
    const find = (url: string) => bubbles.find((props) => props.imageUrl === url);
    // 이름이 없으면 blob URL이라 .9.png인지 몰라 검정 마커가 그림으로 남는다.
    expect(find("blob:me1")).toMatchObject({ sourceName: "mine.9.png", edit: undefined });
    expect(find("blob:me2")).toMatchObject({ sourceName: "mine-2.9.png", edit: { flipX: true } });
    expect(find("blob:you2")).toMatchObject({ sourceName: "yours-2.png" });
  });

  it.each(["ios", "android"] as const)("편집기와 같은 헤더·입력바를 조작할 수 없는 그림으로 보인다 (%s)", (platform) => {
    const { container } = render(<ChatroomScreenPreview visual={createRecordPreviewVisual(emptyPreviewRecord(platform))} />);
    const header = container.querySelector(`.chatroom-header--${platform}`)!;
    expect(header.textContent).toBe(platform === "ios" ? "762채팅방" : "채팅방");
    expect(header.querySelector(".lucide-phone")).toBeTruthy();
    const pill = container.querySelector(".chatroom-inputbar__pill")!;
    expect(pill.textContent).toBe("사용자 입력");
    expect(pill.querySelector(".lucide-hash")).toBeTruthy();
    // 편집기의 슬롯 선택 강조가 따라오지 않는다.
    expect(container.querySelector(".chatroom-inputbar__pill--selected, .ring-2")).toBeNull();
    expect(header.closest("[aria-hidden]")?.hasAttribute("inert")).toBe(true);
    expect(container.querySelector(".content-start")).toBeTruthy();
    expect(container.querySelector(".content-end")).toBeNull();
  });

  it.each([
    ["android", "rgba(136, 170, 204, 0.78)"],
    ["ios", "rgba(255, 255, 255, 0.16)"],
  ] as const)("%s 입력바는 편집기와 같은 바탕을 쓴다(iOS는 슬롯 색 대신 유리)", (platform, backgroundColor) => {
    const visual = createRecordPreviewVisual(emptyPreviewRecord(platform));
    const { container } = render(<ChatroomScreenPreview visual={{ ...visual, chatInput: { ...visual.chatInput, inputBackground: "#88aacc" } }} />);
    expect(container.querySelector(".chatroom-inputbar__pill")).toHaveStyle({ backgroundColor });
  });
});
