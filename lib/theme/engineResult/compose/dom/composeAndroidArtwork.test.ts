// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from "vitest";
import { createEmptyRoleDraft } from "@/lib/theme/role/projection";
import { composeAndroidArtwork, composeAndroidSplashes } from "./composeAndroidArtwork";
afterEach(() => vi.restoreAllMocks());
it("renders portrait and landscape using only the background", async () => {
  vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:test");
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
  vi.stubGlobal("Image", class { naturalWidth = 300; naturalHeight = 400; decode() { return Promise.resolve(); } });
  const drawImage = vi.fn();
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ drawImage, fillRect: vi.fn(), beginPath: vi.fn(), roundRect: vi.fn(), fill: vi.fn() } as unknown as CanvasRenderingContext2D);
  const sizes: number[][] = [];
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(function (this: HTMLCanvasElement, callback) {
    sizes.push([this.width, this.height]); callback(new Blob(["splash"], { type: "image/png" }));
  });
  try {
    const result = await composeAndroidSplashes(new Blob());
    expect(result.map(blob => blob.type)).toEqual(["image/png", "image/png"]);
    expect(sizes).toEqual([[1440, 2560], [2560, 1440]]);
    expect(drawImage).toHaveBeenCalledTimes(2);
  } finally { vi.unstubAllGlobals(); }
});
it("keeps the draft when canvas decoding fails", async () => {
  const draft = createEmptyRoleDraft();
  draft.uploads.profile_image_1 = [{ id: "profile", source: "user", file: new File(["profile"], "profile.png") }];
  draft.selections.profile_image_1 = "profile";
  expect(await composeAndroidArtwork(draft)).toBe(draft);
});
it("creates both splashes from a selected lock background without tab icons", async () => {
  vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:test");
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
  vi.stubGlobal("Image", class { naturalWidth = 300; naturalHeight = 400; decode() { return Promise.resolve(); } });
  const drawImage = vi.fn();
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ drawImage } as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(callback => callback(new Blob(["splash"])));
  const draft = createEmptyRoleDraft();
  draft.uploads.passcode_background = [{ id: "bg", source: "user", file: new File(["bg"], "bg.png") }];
  draft.selections.passcode_background = "bg";
  const result = await composeAndroidArtwork(draft);
  expect(result.selections.splash).toBe("android-composed-splash");
  expect(result.selections.splash_landscape).toBe("android-composed-splash_landscape");
  expect(drawImage).toHaveBeenCalledTimes(2);
  vi.unstubAllGlobals();
});
it("resizes profile artwork to a selected 144px theme icon", async () => {
  vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:test");
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
  vi.stubGlobal("Image", class { naturalWidth = 300; naturalHeight = 400; decode() { return Promise.resolve(); } });
  const drawImage = vi.fn();
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ drawImage } as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(function (this: HTMLCanvasElement, callback) {
    expect([this.width, this.height]).toEqual([144, 144]);
    callback(new Blob(["icon"], { type: "image/png" }));
  });
  const draft = createEmptyRoleDraft();
  draft.uploads.profile_image_1 = [{ id: "profile", source: "user", file: new File(["profile"], "profile.png") }];
  draft.selections.profile_image_1 = "profile";
  const next = await composeAndroidArtwork(draft);
  expect(next.selections.theme_icon).toBe("android-composed-theme_icon");
  expect(next.uploads.theme_icon?.[0]?.file?.name).toBe("theme_icon.png");
  expect(drawImage).toHaveBeenCalledWith(expect.anything(), 0, -24, 144, 192);
  vi.unstubAllGlobals();
});
