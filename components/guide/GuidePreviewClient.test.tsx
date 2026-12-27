import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import GuidePreviewPage, { metadata } from "@/app/guide-preview/page";
import { editingSteps, guideContent } from "@/lib/guide/content";
import { indexablePaths } from "@/lib/seo/site";

vi.mock("@/components/layout/SiteHeader", () => ({ default: () => null }));
vi.mock("./EasyStepMedia", () => ({ EasyStepMediaFrame: ({ label }: { label: string }) => <span>{label}</span> }));

afterEach(() => {
  cleanup();
  window.history.replaceState(null, "", "/");
});

const loadPage = () => GuidePreviewPage({ searchParams: Promise.resolve({ platform: "android" }) });

it("색인하지 않고 두 기기 본문을 모두 서버에서 그린다", async () => {
  expect(metadata.robots).toEqual({ index: false, follow: false });
  expect(indexablePaths.map(({ path }) => path)).not.toContain("/guide-preview");
  const html = renderToString(await loadPage());
  for (const step of [...editingSteps, ...guideContent.android.fileSteps, ...guideContent.ios.fileSteps]) expect(html).toContain(step.title);
  expect(html.match(/id="step-7"/g)).toHaveLength(1);
});

it("기기를 바꾸면 적용 단계와 목차, 주소가 함께 바뀐다", async () => {
  window.history.replaceState(null, "", "/guide-preview");
  const { container } = render(await loadPage());
  const index = within(screen.getByRole("navigation", { name: "가이드 목차" }));
  expect(container.querySelector("#step-8")).toHaveTextContent("설치하고 카톡에 적용하기");
  fireEvent.click(screen.getAllByRole("button", { name: "아이폰" })[0]);
  expect(window.location.pathname + window.location.search).toBe("/guide-preview?platform=ios");
  expect(container.querySelector("#step-9")).toHaveTextContent("카카오톡으로 보내 적용하기");
  expect(index.getByRole("link", { name: /받은 파일 찾기/ })).toHaveAttribute("href", "#step-8");
  expect(index.getByRole("link", { name: "문제가 생겼을 때" })).toHaveAttribute("href", "#ios-troubleshooting");
});
