import { describe, expect, it } from "vitest";
import { describeUploadEntry, getCatalogAssetId, resolveDisplaySource } from "./uploadEntrySource";
import type { SlotUploadEntry } from "./state";
import type { RemoteUploadEntry } from "@/lib/theme/systemTemplates/types";
import { defaultImageEditState } from "@/lib/theme/imageEdit";
import { ownedId } from "@/lib/theme/role/ownedId";

const file = new File(["edited"], "edited.png");
const originalFile = new File(["original"], "original.png");
const catalog: NonNullable<SlotUploadEntry["catalog"]> = {
  selection: { kind: "catalog", assetId: "asset", revision: 1, variantKey: "canonical" },
  fileName: "catalog.png", mimeType: "image/png", size: 10,
  sourceScale: 3, width: 10, height: 10, pngSignatureVerified: true,
  previewUrl: "https://example.com/preview.png",
};

describe("describeUploadEntry", () => {
  const origins: Array<{ entry: SlotUploadEntry; origin: string }> = [
    { entry: { id: "legacy" }, origin: "user" },
    { entry: { id: "user", source: "user" }, origin: "user" },
    { entry: { id: ownedId("chat_background", "upload", "engine-job-result"), source: "user" }, origin: "ai" },
    { entry: { id: "future", source: "ai" } as unknown as SlotUploadEntry, origin: "ai" },
    { entry: { id: "admin", source: "admin" }, origin: "admin" },
    { entry: { id: "template", source: "template" }, origin: "template" },
  ];
  for (const { entry, origin } of origins) {
    for (const bytes of ["file", "catalog-only", "none"] as const) {
      it(`${entry.id}: ${origin} / ${bytes}`, () => {
        const input = { ...entry, ...(bytes !== "none" ? { catalog } : {}), ...(bytes === "file" ? { file } : {}) };
        const before = { ...input };
        expect(describeUploadEntry(input)).toEqual({
          origin, bytes,
          display: bytes === "file" ? { kind: "file", file } : bytes === "catalog-only" ? { kind: "url", url: catalog.previewUrl } : { kind: "none" },
          editSource: bytes === "file" ? file : null,
          catalogAssetId: bytes === "none" ? undefined : "asset",
          fileName: bytes === "file" ? file.name : bytes === "catalog-only" ? catalog.fileName : undefined,
        });
        expect(input).toEqual(before);
      });
    }
  }
  it("uses original bytes for editing while displaying edited bytes", () => {
    expect(describeUploadEntry({ id: "edited", file, catalog, imageEdit: {
      originalFile, originalName: originalFile.name, originalSize: originalFile.size,
      editedAt: 1, state: defaultImageEditState,
    } })).toMatchObject({ display: { kind: "file", file }, editSource: originalFile });
  });
  it("keeps catalog-only status without a preview and does not infer AI from arbitrary substrings", () => {
    expect(describeUploadEntry({ id: "engine-owner:upload:manual-engine-x", catalog: { ...catalog, previewUrl: undefined } }))
      .toMatchObject({ origin: "user", bytes: "catalog-only", display: { kind: "none" }, editSource: null });
  });
});

it("reads both catalog reference shapes and absent references", () => {
  const remote: RemoteUploadEntry = { id: "remote", fileName: "remote.png", mimeType: "image/png", size: 10, catalog: catalog.selection };
  expect(getCatalogAssetId(remote)).toBe("asset");
  expect(getCatalogAssetId({ id: "slot", catalog })).toBe("asset");
  expect(getCatalogAssetId({ id: "empty" })).toBeUndefined();
  expect(getCatalogAssetId({ ...remote, catalog: undefined })).toBeUndefined();
});

describe("resolveDisplaySource", () => {
  const base = { name: "theme.png", path: "theme.png", size: 0 };
  it("prefers file to both URLs", () => {
    expect(resolveDisplaySource({ ...base, file, previewUrl: "preview", sourceUrl: "source" })).toEqual({ kind: "file", file });
  });
  it("prefers preview URL to source URL", () => {
    expect(resolveDisplaySource({ ...base, previewUrl: "preview", sourceUrl: "source" })).toEqual({ kind: "url", url: "preview" });
  });
  it("falls back to source URL and then none", () => {
    expect(resolveDisplaySource({ ...base, sourceUrl: "source" })).toEqual({ kind: "url", url: "source" });
    expect(resolveDisplaySource(base)).toEqual({ kind: "none" });
  });
});
