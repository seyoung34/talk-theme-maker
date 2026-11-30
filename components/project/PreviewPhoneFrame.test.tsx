import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { PreviewPhoneFrame } from "./PreviewPhoneFrame";

afterEach(cleanup);

describe("PreviewPhoneFrame", () => {
  it("hides only the decorative shell from assistive tech and keeps the preview content exposed", () => {
    const { container } = render(
      <PreviewPhoneFrame platform="ios">
        <section aria-label="미리보기"><button type="button">선물하기</button></section>
      </PreviewPhoneFrame>,
    );
    const frame = container.querySelector("[data-preview-frame]")!;
    // 장식 요소는 정확히 하나이고 비어 있다(내용을 품고 숨기지 않는다).
    const hidden = frame.querySelectorAll('[aria-hidden="true"]');
    expect(hidden).toHaveLength(1);
    expect(hidden[0].childElementCount).toBe(0);
    expect(hidden[0].textContent).toBe("");
    // 프레임 자신과 미리보기 내용은 숨겨지지 않는다.
    expect(frame.getAttribute("aria-hidden")).toBeNull();
    const button = screen.getByRole("button", { name: "선물하기" });
    expect(button.closest('[aria-hidden="true"]')).toBeNull();
    expect(screen.getByRole("region", { name: "미리보기" })).toBeTruthy();
  });

  it("labels the frame with the platform", () => {
    const { container } = render(<PreviewPhoneFrame platform="android"><div /></PreviewPhoneFrame>);
    expect(container.querySelector('[data-preview-frame="android"]')).not.toBeNull();
  });
});
