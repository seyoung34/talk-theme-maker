// @vitest-environment happy-dom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const imageUrlForPreview = vi.hoisted(() => vi.fn());
const acquire = vi.hoisted(() => vi.fn((file: File) => `blob:${file.name}`));
const release = vi.hoisted(() => vi.fn());
vi.mock("@/components/preview/previewResourceUtils", () => ({ imageUrlForPreview }));
vi.mock("@/lib/theme/preview/sharedImageCache", () => ({ acquireSharedImageUrl: acquire, releaseSharedImageUrl: release }));

import { useUploadPreviewUrls } from "@/components/project/hooks/useUploadPreviewUrls";
import { describeUploadEntry } from "@/lib/theme/project/uploadEntrySource";
import type { SlotUploads } from "@/lib/theme/project/state";

const uploadsOf = (file: File): SlotUploads => ({ slot: [{ id: "bubble", file }] });
const ninePatch = (name = "bubble_image.9.png") => new File(["x"], name, { type: "image/png" });
let settle: Map<string, { resolve: (url: string) => void; reject: (error: Error) => void }>;

beforeEach(() => {
  settle = new Map();
  imageUrlForPreview.mockImplementation((file: File) => new Promise<string>((resolve, reject) => { settle.set(file.name, { resolve, reject }); }));
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

it("나인패치는 마커를 뗀 data URL만 보여 주고 그 URL은 해제하지 않는다", async () => {
  const file = ninePatch();
  const uploads = uploadsOf(file);
  const { result, unmount } = renderHook(() => useUploadPreviewUrls(uploads));
  expect(result.current).toEqual({});
  expect(imageUrlForPreview).toHaveBeenCalledWith(file, true);
  await act(async () => settle.get(file.name)!.resolve("data:clean"));
  expect(result.current).toEqual({ bubble: "data:clean" });
  // 편집기와 내보내기가 읽는 원본은 마커가 있는 File 그대로다.
  expect(describeUploadEntry(uploads.slot![0]).editSource).toBe(file);
  unmount();
  expect(acquire).not.toHaveBeenCalled();
  expect(release).not.toHaveBeenCalled();
});

it("교체된 뒤 늦게 도착한 결과는 버린다", async () => {
  const first = ninePatch("first.9.png");
  const second = ninePatch("second.9.png");
  const { result, rerender } = renderHook(({ uploads }) => useUploadPreviewUrls(uploads), { initialProps: { uploads: uploadsOf(first) } });
  rerender({ uploads: uploadsOf(second) });
  await act(async () => settle.get("second.9.png")!.resolve("data:second"));
  await act(async () => settle.get("first.9.png")!.resolve("data:first"));
  expect(result.current).toEqual({ bubble: "data:second" });
});

it("마커를 떼지 못하면 원본을 보여 주고, 언마운트 뒤 실패는 URL을 만들지 않는다", async () => {
  const file = ninePatch();
  const uploads = uploadsOf(file);
  const { result, unmount } = renderHook(() => useUploadPreviewUrls(uploads));
  await act(async () => settle.get(file.name)!.reject(new Error("broken")));
  expect(result.current).toEqual({ bubble: `blob:${file.name}` });
  unmount();
  expect(release).toHaveBeenCalledWith(`blob:${file.name}`);

  acquire.mockClear();
  const late = renderHook(() => useUploadPreviewUrls(uploads));
  late.unmount();
  await act(async () => settle.get(file.name)!.reject(new Error("late")));
  expect(acquire).not.toHaveBeenCalled();
});
