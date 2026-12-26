import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createRef, type ComponentProps } from "react";
import { TemplatePreviewModal } from "./TemplatePreviewModal";
import { chatListPreviewRows, friendBirthdayRows } from "@/lib/theme/systemTemplates/previewScreenData";
import { createRecordPreviewVisual, emptyPreviewRecord } from "./userTemplateVisual";

const preview = (onStart: (platform: "android" | "ios") => void): ComponentProps<typeof TemplatePreviewModal>["preview"] => ({
  title: "Test", eyebrow: "Test", closeLabel: "닫기", androidLabel: "Android 편집 계속하기", iosLabel: "iOS 사용 불가",
  visual: {} as ComponentProps<typeof TemplatePreviewModal>["preview"]["visual"], availablePlatforms: ["android"], onStart,
});

afterEach(() => { cleanup(); localStorage.clear(); });

it.each([undefined, "/portrait.png"])("채팅방에서는 사진과 대체 아이콘을 빼고 프로필에는 설명만 남긴다 (%s)", (profileImage) => {
  const visual = { ...createRecordPreviewVisual(emptyPreviewRecord("android")), profileImage };
  render(<TemplatePreviewModal preview={{ ...preview(vi.fn()), visual }} roleStart={false} onClose={() => {}} />);
  const next = () => fireEvent.click(screen.getByRole("button", { name: "다음 화면" }));
  next();
  next();
  expect(document.querySelector('[data-preview-screen] :is(img[src="/portrait.png"], .lucide-user-round)')).toBeNull();
  next();
  expect(screen.queryByText("내 프로필")).toBeNull();
  expect(screen.getByText("기본 프로필 사진")).toBeTruthy();
});

describe("template preview start", () => {
  it("keeps the original platform button when the gate is off", () => {
    const start = vi.fn();
    const { container } = render(<TemplatePreviewModal preview={preview(start)} roleStart={false} isPreviewLoading onClose={() => {}} />);
    const button = screen.getByRole("button", { name: "Android 편집 계속하기" });
    expect(container.textContent).not.toContain("선택한 템플릿으로 시작");
    fireEvent.click(button);
    expect(start).toHaveBeenCalledWith("android", "friends");
  });

  it("uses the remembered platform with the gate on", () => {
    localStorage.setItem("kakaotalk-theme-maker:last-platform:v1", "android");
    const start = vi.fn();
    render(<TemplatePreviewModal preview={preview(start)} roleStart isPreviewLoading onClose={() => {}} />);
    expect(screen.queryByText("Android 편집 계속하기")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "선택한 템플릿으로 시작" }));
    expect(start).toHaveBeenCalledWith("android", "friends");
    localStorage.clear();
  });

  it("데스크톱에서도 시작 버튼을 옆으로 빼지 않고 폰 아래 한 열로 둔다", () => {
    const model = preview(vi.fn());
    render(<TemplatePreviewModal preview={{ ...model, visual: { ...model.visual, platform: "android" } }} roleStart isPreviewLoading onClose={() => {}} />);
    const actions = screen.getByRole("button", { name: "선택한 템플릿으로 시작" }).parentElement!;
    const layout = actions.parentElement!;
    expect(layout.className).not.toMatch(/\b(sm|md|lg|xl):grid-cols/);
    expect(layout.lastElementChild).toBe(actions);
    expect(layout.firstElementChild?.querySelector("[data-preview-frame]")).toBeTruthy();
  });

  it("편집기와 같은 폰 앵커를 쓰고, 보고 있던 화면 ID를 넘긴다", () => {
    const start = vi.fn();
    const frameRef = createRef<HTMLDivElement>();
    const model = preview(start);
    render(<TemplatePreviewModal preview={{ ...model, visual: { ...model.visual, platform: "ios" }, screenImages: { friends: "/f.webp", chats: "/c.webp", chatroom: "/r.webp", profile: "/p.webp" } }} roleStart={false} phoneFrameRef={frameRef} onClose={() => {}} />);
    expect(frameRef.current?.getAttribute("data-preview-frame")).toBe("ios");
    expect(frameRef.current?.querySelector("[data-preview-screen] img")?.getAttribute("src")).toBe("/f.webp");
    fireEvent.click(screen.getByRole("button", { name: "다음 화면" }));
    fireEvent.click(screen.getByRole("button", { name: "다음 화면" }));
    fireEvent.click(screen.getByRole("button", { name: "Android 편집 계속하기" }));
    expect(start).toHaveBeenCalledWith("android", "chatroom");
  });
});

it("탭바와 채팅 목록의 안읽음 배지는 테마 색이 아니라 편집기 배지 색을 쓴다", () => {
  const visual = { ...createRecordPreviewVisual(emptyPreviewRecord("android")), unreadColor: "#000000" };
  render(<TemplatePreviewModal preview={{ ...preview(vi.fn()), visual }} roleStart={false} onClose={() => {}} />);
  fireEvent.click(screen.getByRole("button", { name: "다음 화면" }));
  for (const count of ["12", "8", "2", "5"]) {
    const badge = screen.getByText(count);
    expect(badge).toHaveStyle({ backgroundColor: "#ff6b37" });
    expect(badge.className).toContain("text-white");
  }
});

it("편집기와 같은 자리에 같은 색을 쓴다: 이름은 제목, 상태 메시지는 설명, 채팅 목록은 본문 색", () => {
  const visual = { ...createRecordPreviewVisual(emptyPreviewRecord("android")), titleColor: "#111111", descriptionColor: "#222222", paragraphColor: "#333333", sectionTitleColor: "#444444", mainHeaderForegroundColor: "#555555" };
  render(<TemplatePreviewModal preview={{ ...preview(vi.fn()), visual }} roleStart={false} onClose={() => {}} />);
  const colorOf = (text: string) => screen.getAllByText(text).map((element) => element.style.color);
  expect(colorOf("내 프로필")).toEqual(["", "#111111"]);
  expect(screen.getAllByText("내 프로필")[0].parentElement).toHaveStyle({ color: "#555555" });
  expect(colorOf("업데이트 프로필 12")).toEqual(["#444444"]);
  expect(colorOf(friendBirthdayRows[0].sub)[0]).toBe("#222222");
  fireEvent.click(screen.getByRole("button", { name: "다음 화면" }));
  expect(colorOf(chatListPreviewRows[0].name)[0]).toBe("#111111");
  expect(colorOf(chatListPreviewRows[0].message)[0]).toBe("#333333");
  expect(colorOf(chatListPreviewRows[0].time)[0]).toBe("#333333");
});
