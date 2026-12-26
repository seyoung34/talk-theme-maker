import { act, renderHook, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { useCardThumbnails } from "./useCardThumbnails";

it("falls back after a failed fetch or blob URL and continues the queue", async () => {
  const { result, unmount } = renderHook(useCardThumbnails);
  const read = async () => undefined;
  const bake = async () => new Blob(["image"]);
  const url = vi.spyOn(URL, "createObjectURL").mockImplementationOnce(() => { throw new Error("blob"); }).mockReturnValue("blob:ok");
  try {
    act(() => {
      result.current.request("network", { read, bake: async () => { throw new TypeError("Failed to fetch"); } });
      result.current.request("blob", { read, bake });
      result.current.request("next", { read, bake });
    });
    await waitFor(() => expect(result.current.thumbnails).toEqual({ network: "failed", blob: "failed", next: { url: "blob:ok" } }));
  } finally {
    unmount();
    url.mockRestore();
  }
});
