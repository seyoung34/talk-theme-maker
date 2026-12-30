import { expect, it, vi } from "vitest";
import { readThemeImagePalette } from "./themeImagePalette";
import { extractThemeImagePalette } from "@/lib/theme/colorPalette";

vi.mock("@/lib/theme/colorPalette", () => ({ extractThemeImagePalette: vi.fn() }));

it("shares a pending decode and retries a failed decode", async () => {
  let finish!: (value: { representative: string; average: string; top: string; bottom: string; accent: string }) => void;
  const palette = { representative: "#112233", average: "#112233", top: "#112233", bottom: "#112233", accent: "#112233" };
  const file = new File(["image"], "image.png");
  const source = { file, name: file.name, path: "main/image.png", size: file.size };
  vi.mocked(extractThemeImagePalette).mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
  const editor = readThemeImagePalette(source);
  const exported = readThemeImagePalette(source);
  expect(extractThemeImagePalette).toHaveBeenCalledTimes(1);
  finish(palette);
  expect(await Promise.all([editor, exported])).toEqual([palette, palette]);
  vi.mocked(extractThemeImagePalette).mockRejectedValueOnce(new Error("decode"));
  await expect(readThemeImagePalette(source, "#ffffff")).rejects.toThrow("decode");
  vi.mocked(extractThemeImagePalette).mockResolvedValueOnce(palette);
  await expect(readThemeImagePalette(source, "#ffffff")).resolves.toEqual(palette);
});
