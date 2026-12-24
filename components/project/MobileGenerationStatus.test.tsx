import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { MobileGenerationStatus } from "./MobileGenerationStatus";

afterEach(cleanup);

it("shows only work in progress so a finished state never covers the preview", () => {
  const view = render(<MobileGenerationStatus progress={{ state: "running", text: "이미지 작업 중", busy: true, hasUnreadReady: false }} />);
  expect(screen.getByRole("status")).toHaveTextContent("이미지 작업 중");
  view.rerender(<MobileGenerationStatus progress={{ state: "ready", text: "결과 준비됨", busy: false, hasUnreadReady: true }} />);
  expect(view.container).toBeEmptyDOMElement();
});
