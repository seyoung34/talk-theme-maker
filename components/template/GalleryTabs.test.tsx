import { useState } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { GalleryTabs, type GalleryTab } from "./GalleryTabs";
afterEach(cleanup);
function Harness({ ai = true }) {
  const [active, setActive] = useState<GalleryTab>(ai ? "ai" : "theme");
  return <><GalleryTabs active={active} ai={ai} onChange={setActive} /><div role="tabpanel" id={`template-panel-${active}`} aria-labelledby={`template-tab-${active}`}>{active === "personal" ? <>아직 저장된 템플릿이 없어요 · <button onClick={() => setActive("theme")}>템플릿 보기</button></> : active}</div></>;
}
it("keeps tab order, ARIA selection and wrapping keyboard navigation", () => {
  render(<Harness />);
  const tabs = screen.getAllByRole("tab");
  expect(tabs.map(t => t.textContent)).toEqual(["AI 테마 생성 템플릿", "테마 템플릿", "내 템플릿"]);
  fireEvent.keyDown(tabs[0], { key: "End" });
  expect(tabs[2]).toHaveAttribute("aria-selected", "true");
  expect(tabs[2]).toHaveFocus();
  expect(screen.getByRole("tabpanel")).toHaveAccessibleName("내 템플릿");
  fireEvent.click(screen.getByText("템플릿 보기"));
  expect(tabs[1]).toHaveAttribute("aria-selected", "true");
  fireEvent.keyDown(tabs[1], { key: "Home" });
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
