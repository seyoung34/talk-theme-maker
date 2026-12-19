import { afterEach, describe, expect, it, vi } from "vitest";
import { acquireSharedImageUrl, releaseSharedImageUrl, loadSharedImage } from "./sharedImageCache";

afterEach(() => vi.unstubAllGlobals());

describe("shared image cache", () => {
  it("shares a File until its last consumer releases it", () => {
    const createObjectURL = vi.fn(() => "blob:shared");
    const revokeObjectURL = vi.fn();
    vi.stubGlobal("URL", { createObjectURL, revokeObjectURL });
    const file = new File(["a"], "a.png");
    const first = acquireSharedImageUrl(file);
    const second = acquireSharedImageUrl(file);
    expect(first).toBe(second);
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    releaseSharedImageUrl(first);
    expect(revokeObjectURL).not.toHaveBeenCalled();
    releaseSharedImageUrl(second);
    releaseSharedImageUrl(second);
    expect(revokeObjectURL).toHaveBeenCalledExactlyOnceWith(first);
    acquireSharedImageUrl(file);
    expect(createObjectURL).toHaveBeenCalledTimes(2);
    releaseSharedImageUrl(first);
  });

  it("keeps distinct Files independent even with identical metadata", () => {
    const createObjectURL = vi.fn().mockReturnValueOnce("blob:a").mockReturnValueOnce("blob:b");
    const revokeObjectURL = vi.fn();
    vi.stubGlobal("URL", { createObjectURL, revokeObjectURL });
    const a = acquireSharedImageUrl(new File(["a"], "same.png"));
    const b = acquireSharedImageUrl(new File(["b"], "same.png"));
    expect(createObjectURL).toHaveBeenCalledTimes(2);
    releaseSharedImageUrl(a);
    expect(revokeObjectURL).toHaveBeenCalledExactlyOnceWith(a);
    releaseSharedImageUrl(b);
    expect(revokeObjectURL).toHaveBeenCalledTimes(2);
  });

  it("tolerates missing browser APIs and borrowed URLs", () => {
    vi.stubGlobal("URL", undefined);
    expect(acquireSharedImageUrl(new File([], "a"))).toBe("");
    expect(() => releaseSharedImageUrl("https://example.test/image.png")).not.toThrow();
  });

  it("shares concurrent image loads and allows retry after failure", async () => {
    const constructed: { onload: () => void; onerror: () => void }[] = [];
    vi.stubGlobal("Image", class {
      constructor() { constructed.push(this as unknown as typeof constructed[number]); }
    });
    const first = loadSharedImage("image");
    expect(loadSharedImage("image")).toBe(first);
    constructed[0].onerror();
    await expect(first).rejects.toThrow("Image load failed");
    const retry = loadSharedImage("image");
    expect(constructed).toHaveLength(2);
    constructed[1].onload();
    await expect(retry).resolves.toBe(constructed[1]);
  });
});
