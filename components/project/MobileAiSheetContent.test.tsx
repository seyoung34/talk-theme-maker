import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { MobileAiSheetContent } from "./MobileAiSheetContent";
afterEach(cleanup);
it("renders the panel without a back button", () => {
  render(<MobileAiSheetContent><p>공유 패널</p></MobileAiSheetContent>);
  expect(screen.getByText("공유 패널")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "편집 패널로 돌아가기" })).toBeNull();
});
