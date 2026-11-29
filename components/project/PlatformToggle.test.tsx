import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PlatformToggle } from "./PlatformToggle";

afterEach(cleanup);

describe("PlatformToggle", () => {
  it("requests a different platform without changing its controlled selection", () => {
    const onChange = vi.fn();
    render(<PlatformToggle platform="ios" onChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: "iOS" }));
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Android" }));
    expect(onChange).toHaveBeenCalledWith("android");
    expect(screen.getByRole("button", { name: "iOS" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("prevents changes while disabled", () => {
    const onChange = vi.fn();
    render(<PlatformToggle platform="android" disabled onChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: "iOS" }));
    expect(onChange).not.toHaveBeenCalled();
  });
});
