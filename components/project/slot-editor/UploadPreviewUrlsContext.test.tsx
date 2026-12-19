import { type ReactNode } from "react";
import { cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { UploadPreviewUrlsProvider, useSharedUploadPreviewUrls } from "@/components/project/slot-editor/UploadPreviewUrlsContext";
import { useUploadPreviewUrls } from "@/components/project/hooks/useUploadPreviewUrls";
import type { SlotUploads } from "@/lib/theme/project/state";

const originalUrl = globalThis.URL;
let createObjectURL: ReturnType<typeof vi.fn>;

beforeEach(() => {
  createObjectURL = vi.fn((file: File) => `blob:${file.name}`);
  vi.stubGlobal("URL", { ...originalUrl, createObjectURL, revokeObjectURL: vi.fn() });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const file = new File(["x"], "a.png", { type: "image/png" });
const uploads: SlotUploads = { a: [{ id: "u1", file }] };

describe("useSharedUploadPreviewUrls", () => {
  it("공급자 밖에서는 예전처럼 자기 blob URL을 만든다", () => {
    const { result } = renderHook(() => useSharedUploadPreviewUrls(uploads));
    expect(result.current).toEqual({ u1: "blob:a.png" });
    expect(createObjectURL).toHaveBeenCalledTimes(1);
  });

  it("공급자 안의 소비자는 URL을 만들지 않고 공급자 값을 그대로 쓴다", () => {
    function Wrapper({ children }: { children: ReactNode }) {
      const urls = useUploadPreviewUrls(uploads);
      return <UploadPreviewUrlsProvider value={urls}>{children}</UploadPreviewUrlsProvider>;
    }
    const { result } = renderHook(() => ({ first: useSharedUploadPreviewUrls(uploads), second: useSharedUploadPreviewUrls(uploads) }), { wrapper: Wrapper });
    expect(result.current.first).toEqual({ u1: "blob:a.png" });
    expect(result.current.second).toBe(result.current.first);
    // 공급자 한 곳에서만 만든다(소비자 둘이 더 만들지 않는다).
    expect(createObjectURL).toHaveBeenCalledTimes(1);
  });
});
