import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { InlineProjectName } from "./InlineProjectName";
afterEach(cleanup);
describe("InlineProjectName", () => {
  it("saves trimmed names on Enter and ignores empty names", () => {
    const save = vi.fn(); render(<InlineProjectName value="원본" onSave={save} />);
    fireEvent.click(screen.getByRole("button")); const input = screen.getByRole("textbox");
    fireEvent.change(input, { target: { value: " 새 이름 " } }); fireEvent.keyDown(input, { key: "Enter" });
    expect(save).toHaveBeenCalledWith("새 이름");
    fireEvent.click(screen.getByRole("button")); fireEvent.change(screen.getByRole("textbox"), { target: { value: " " } }); fireEvent.blur(screen.getByRole("textbox"));
    expect(save).toHaveBeenCalledTimes(1);
  });
  it("uses the same input limit as name validation", () => {
    render(<InlineProjectName value="원본" onSave={vi.fn()} />);
    fireEvent.click(screen.getByRole("button"));
    expect(screen.getByRole("textbox")).toHaveAttribute("maxlength", "25");
  });
  it("cancels with Escape", () => {
    const save = vi.fn(); render(<InlineProjectName value="원본" onSave={save} />); fireEvent.click(screen.getByRole("button"));
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "변경" } }); fireEvent.keyDown(screen.getByRole("textbox"), { key: "Escape" }); expect(save).not.toHaveBeenCalled();
  });
});
