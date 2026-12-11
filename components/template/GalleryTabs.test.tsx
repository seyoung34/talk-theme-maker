import { useState } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { GalleryTabs, type GalleryTab } from "./GalleryTabs";
afterEach(cleanup);
it("distinguishes pointer clicks, keyboard activation and arrow navigation", () => {
  const onChange = vi.fn(); render(<GalleryTabs active="theme" ai onChange={onChange} />);
  fireEvent.click(screen.getAllByRole("tab")[1], { detail: 1 });
  expect(onChange).toHaveBeenLastCalledWith("ai", "click");
  fireEvent.click(screen.getAllByRole("tab")[1], { detail: 0 });
  expect(onChange).toHaveBeenLastCalledWith("ai", "keyboard");
  fireEvent.keyDown(screen.getAllByRole("tab")[0], { key: "ArrowRight" });
  expect(onChange).toHaveBeenLastCalledWith("ai", "keyboard");
});
function Harness({ ai = true }) {
  const [active, setActive] = useState<GalleryTab>("theme");
  return <><GalleryTabs active={active} ai={ai} onChange={setActive} /><div role="tabpanel" id={`template-panel-${active}`} aria-labelledby={`template-tab-${active}`}>{active === "personal" ? <>아직 저장된 템플릿이 없어요 · <button onClick={() => setActive("theme")}>템플릿 보기</button></> : active}</div></>;
}
it("keeps tab order, ARIA selection and wrapping keyboard navigation", () => {
  render(<Harness />);
  const tabs = screen.getAllByRole("tab");
  expect(tabs.map(t => t.textContent)).toEqual(["테마 템플릿", "AI 테마 생성 템플릿", "내 템플릿"]);
  fireEvent.keyDown(tabs[0], { key: "End" });
  expect(tabs[2]).toHaveAttribute("aria-selected", "true");
  expect(tabs[2]).toHaveFocus();
  expect(screen.getByRole("tabpanel")).toHaveAccessibleName("내 템플릿");
  fireEvent.click(screen.getByText("템플릿 보기"));
  expect(tabs[0]).toHaveAttribute("aria-selected", "true");
  fireEvent.keyDown(tabs[0], { key: "Home" });
  fireEvent.keyDown(tabs[0], { key: "ArrowLeft" });
  expect(tabs[2]).toHaveFocus();
  fireEvent.keyDown(tabs[2], { key: "ArrowRight" });
  expect(tabs[0]).toHaveFocus();
});
it("retains personal navigation when AI is unavailable", () => {
  render(<Harness ai={false} />);
  expect(screen.getAllByRole("tab")).toHaveLength(2);
  fireEvent.keyDown(screen.getAllByRole("tab")[0], { key: "ArrowRight" });
  expect(screen.getByRole("tabpanel")).toHaveAccessibleName("내 템플릿");
});
