// @vitest-environment happy-dom
import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import EditLoading from "@/app/edit/loading";
import { EditorSkeletonPage } from "@/components/project/EditorSkeleton";

it("편집기 라우트 로딩은 보조기술에 로딩을 알리고, 그림은 숨긴다", () => {
  const { container } = render(<EditLoading />);
  expect(screen.getByRole("status").textContent).toBe("편집기를 불러오는 중입니다.");
  expect(screen.getByRole("status").closest("[aria-hidden]")).toBeNull();
  expect(container.querySelector("[data-editor-skeleton]")?.getAttribute("aria-hidden")).toBe("true");
});

it("전환 레이어가 복제할 원본에는 안내를 넣지 않는다", () => {
  render(<EditorSkeletonPage />);
  expect(screen.queryByRole("status")).toBeNull();
});
