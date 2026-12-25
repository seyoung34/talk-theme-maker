// @vitest-environment happy-dom
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { usePreviewRoleUrls, usePreviewRoleUrlState } from "@/components/preview/previewResourceUtils";
import { useUploadPreviewUrls } from "@/components/project/hooks/useUploadPreviewUrls";
import type { ThemeProjectFile } from "@/lib/theme/project/types";
import type { ThemeResourceRole } from "@/lib/theme/types";

type Files = Partial<Record<ThemeResourceRole, ThemeProjectFile>>;

const originalUrl = globalThis.URL;
let createObjectURL: ReturnType<typeof vi.fn>;
let revokeObjectURL: ReturnType<typeof vi.fn>;
let counter = 0;

const uploaded = (name: string, lastModified = 1): ThemeProjectFile => ({
  path: `Images/${name}`,
  name,
  size: 1,
  file: new File(["x"], name, { type: "image/png", lastModified }),
});
const remote = (name: string, url: string): ThemeProjectFile => ({ path: `Images/${name}`, name, size: 0, sourceUrl: url });

beforeEach(() => {
  counter = 0;
  createObjectURL = vi.fn((file: File) => `blob:${file.name}#${counter++}`);
  revokeObjectURL = vi.fn();
  vi.stubGlobal("URL", { ...originalUrl, createObjectURL, revokeObjectURL });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("usePreviewRoleUrls", () => {
  it("shares ownership with upload thumbnails across independent unmounts", async () => {
    const image = uploaded("shared.png");
    const uploads = renderHook(() => useUploadPreviewUrls({ slot: [{ id: "upload", file: image.file! }] }));
    const preview = renderHook(() => usePreviewRoleUrls({ main_background: image }, { stripNinePatch: false }));
    await waitFor(() => expect(preview.result.current.main_background).toBe(uploads.result.current.upload));
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    uploads.unmount();
    expect(revokeObjectURL).not.toHaveBeenCalled();
    preview.unmount();
    expect(revokeObjectURL).toHaveBeenCalledTimes(1);
  });

  it("role 일부만 바뀌면 바뀐 role만 다시 로드하고 나머지 URL은 재사용한다", async () => {
    const bg = uploaded("bg.png");
    const p1 = uploaded("p1.png");
    const { result, rerender } = renderHook(({ files }: { files: Files }) => usePreviewRoleUrls(files, { stripNinePatch: false }), {
      initialProps: { files: { main_background: bg, profile_image_1: p1 } as Files },
    });
    await waitFor(() => expect(Object.keys(result.current)).toHaveLength(2));
    const firstBackgroundUrl = result.current.main_background;
    const firstProfileUrl = result.current.profile_image_1;
    expect(createObjectURL).toHaveBeenCalledTimes(2);

    // 같은 내용의 새 객체로 다시 렌더해도 재로딩하지 않는다.
    rerender({ files: { main_background: { ...bg }, profile_image_1: { ...p1 } } });
    expect(createObjectURL).toHaveBeenCalledTimes(2);

    rerender({ files: { main_background: bg, profile_image_1: uploaded("p1-new.png") } });
    await waitFor(() => expect(result.current.profile_image_1).not.toBe(firstProfileUrl));
    expect(createObjectURL).toHaveBeenCalledTimes(3);
    expect(createObjectURL.mock.calls[2][0].name).toBe("p1-new.png");
    expect(result.current.main_background).toBe(firstBackgroundUrl);
    // 교체된 role의 옛 blob URL만 정리한다.
    await waitFor(() => expect(revokeObjectURL).toHaveBeenCalledTimes(1));
    expect(revokeObjectURL).toHaveBeenCalledWith(firstProfileUrl);
  });

  it("사라진 role의 blob URL을 해제하고, 원격 URL은 해제 대상에 넣지 않는다", async () => {
    const bg = uploaded("bg.png");
    const remoteFile = remote("remote.png", "https://cdn.test/remote.png");
    const { result, rerender } = renderHook(({ files }: { files: Files }) => usePreviewRoleUrls(files, { stripNinePatch: false }), {
      initialProps: { files: { main_background: bg, profile_image_1: remoteFile } as Files },
    });
    await waitFor(() => expect(Object.keys(result.current)).toHaveLength(2));
    expect(result.current.profile_image_1).toBe("https://cdn.test/remote.png");
    const bgUrl = result.current.main_background;

    rerender({ files: { profile_image_1: remoteFile } });
    await waitFor(() => expect(result.current.main_background).toBeUndefined());
    await waitFor(() => expect(revokeObjectURL).toHaveBeenCalledWith(bgUrl));
    expect(revokeObjectURL).toHaveBeenCalledTimes(1);
  });

  it("언마운트하면 남은 blob URL을 모두 해제한다", async () => {
    const files: Files = { main_background: uploaded("bg.png"), profile_image_1: uploaded("p1.png") };
    const { result, unmount } = renderHook(() => usePreviewRoleUrls(files, { stripNinePatch: false }));
    await waitFor(() => expect(Object.keys(result.current)).toHaveLength(2));
    unmount();
    expect(revokeObjectURL).toHaveBeenCalledTimes(2);
  });

  it("파일이 바뀌면 새 URL이 정해질 때까지 settled가 아니고, 실패한 role도 정해진 것으로 센다", async () => {
    createObjectURL.mockImplementation((file: File) => { if (file.name === "broken.png") throw new Error("broken"); return `blob:${file.name}`; });
    const { result, rerender } = renderHook(({ files }: { files: Files }) => usePreviewRoleUrlState(files, { stripNinePatch: false }), { initialProps: { files: { main_background: uploaded("a.png") } as Files } });
    expect(result.current.settled).toBe(false);
    await waitFor(() => expect(result.current.settled).toBe(true));
    expect(result.current.urls.main_background).toBe("blob:a.png");
    rerender({ files: { main_background: uploaded("a.png"), profile_image_1: uploaded("broken.png") } });
    expect(result.current.settled).toBe(false);
    await waitFor(() => expect(result.current.settled).toBe(true));
    expect(result.current.urls).toEqual({ main_background: "blob:a.png" });
  });
});
