import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useState } from "react";
import { ThemeColorPicker } from "./ThemeColorPicker";
import { pastelSwatches } from "@/lib/theme/paletteRecommendation";
import { addRecentColor, readRecentColors } from "./color-picker/recentColors";

/** 피커 기본 파스텔은 추천 색 엔진이 만든다. */
const swatch = (label: string) => pastelSwatches.find((item) => item.label === label)!.color.slice(1);

afterEach(() => { cleanup(); window.localStorage.clear(); vi.unstubAllGlobals(); });

function mount(initial: string, onChange = vi.fn(), suggestions?: string[]) {
  function Host() {
    const [value, setValue] = useState(initial);
    return (
      <ThemeColorPicker value={value} label="배경" suggestions={suggestions} onChange={(next) => { setValue(next); onChange(next); }}>
        <button type="button">열기</button>
      </ThemeColorPicker>
    );
  }
  render(<Host />);
  fireEvent.click(screen.getByRole("button", { name: "열기" }));
  return onChange;
}

it("preserves alpha when a swatch is picked and records only the final color on close", async () => {
  const onChange = mount("#80123456");
  fireEvent.click(screen.getByRole("option", { name: "버터" }));
  await waitFor(() => expect(onChange).toHaveBeenLastCalledWith(`#80${swatch("버터")}`));
  fireEvent.click(screen.getByRole("option", { name: "민트" }));
  await waitFor(() => expect(onChange).toHaveBeenLastCalledWith(`#80${swatch("민트")}`));
  expect(readRecentColors()).toEqual([]);
  fireEvent.click(screen.getByRole("button", { name: "열기" }));
  expect(readRecentColors()).toEqual([`#${swatch("민트")}`]);
});

it("records nothing when the picker is closed without a change", () => {
  mount("#123456");
  fireEvent.click(screen.getByRole("button", { name: "열기" }));
  expect(readRecentColors()).toEqual([]);
});

it("turns a hue change on white into a visible tone", async () => {
  const onChange = mount("#FFFFFF");
  fireEvent.change(screen.getByRole("slider", { name: /색조/ }), { target: { value: "200" } });
  await waitFor(() => expect(onChange).toHaveBeenCalled());
  expect(onChange.mock.lastCall![0]).not.toBe("#FFFFFF");
});

it("keeps the hue while brightness passes through black", async () => {
  const onChange = mount("#FF0000");
  const brightness = screen.getByRole("slider", { name: /밝기/ });
  fireEvent.change(brightness, { target: { value: "0" } });
  await waitFor(() => expect(onChange).toHaveBeenLastCalledWith("#000000"));
  fireEvent.change(brightness, { target: { value: "100" } });
  await waitFor(() => expect(onChange).toHaveBeenLastCalledWith("#FF0000"));
});

it("shows theme colors once and offers the eyedropper only when supported", async () => {
  mount("#123456", vi.fn(), ["#abcdef", "#ABCDEF"]);
  expect(screen.getAllByRole("option", { name: /#ABCDEF/ })).toHaveLength(1);
  expect(screen.queryByRole("button", { name: "화면에서 색 고르기" })).toBeNull();
  cleanup();
  vi.stubGlobal("EyeDropper", class { open = async () => ({ sRGBHex: "#010203" }); });
  const onChange = mount("#123456");
  fireEvent.click(await screen.findByRole("button", { name: "화면에서 색 고르기" }));
  await waitFor(() => expect(onChange).toHaveBeenLastCalledWith("#010203"));
});

it("keeps six recent colors, newest first, without duplicates", () => {
  for (const color of ["#000001", "#000002", "#000003", "#000004", "#000005", "#000006", "#000007", "#000003", "bad"]) addRecentColor(color);
  expect(readRecentColors()).toEqual(["#000003", "#000007", "#000006", "#000005", "#000004", "#000002"]);
  window.localStorage.setItem("talktheme:recent-colors", "{broken");
  expect(readRecentColors()).toEqual([]);
});
