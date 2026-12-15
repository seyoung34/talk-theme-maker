import type { SlotUploadEntry } from "@/lib/theme/project/state";
import type { ThemeProjectFile } from "@/lib/theme/project/types";
import type { RemoteUploadEntry } from "@/lib/theme/systemTemplates/types";
import { ownerTokenOf } from "@/lib/theme/role/ownedId";

export type UploadOrigin = "user" | "ai" | "admin" | "template";
export type DisplaySource = { kind: "file"; file: File } | { kind: "url"; url: string } | { kind: "none" };
export type UploadEntryView = {
  origin: UploadOrigin;
  bytes: "file" | "catalog-only" | "none";
  display: DisplaySource;
  editSource: File | null;
  catalogAssetId?: string;
  fileName?: string;
};

export function getCatalogAssetId(entry: SlotUploadEntry | RemoteUploadEntry): string | undefined {
  const catalog = entry.catalog;
  return catalog && ("selection" in catalog ? catalog.selection.assetId : catalog.assetId);
}

export function describeUploadEntry(entry: SlotUploadEntry): UploadEntryView {
  // Accept a future explicit AI tag when reading, without changing persisted source types.
  const source: string | undefined = entry.source;
  const aiId = ownerTokenOf(entry.id)?.rest.startsWith("upload:engine-") ?? false;
  const origin: UploadOrigin = source === "admin" || source === "template" ? source
    : source === "ai" || aiId ? "ai" : "user";
  return {
    origin,
    bytes: entry.file ? "file" : entry.catalog ? "catalog-only" : "none",
    display: entry.file ? { kind: "file", file: entry.file }
      : entry.catalog?.previewUrl ? { kind: "url", url: entry.catalog.previewUrl } : { kind: "none" },
    editSource: entry.imageEdit?.originalFile ?? entry.file ?? null,
    catalogAssetId: getCatalogAssetId(entry),
    fileName: entry.file?.name ?? entry.catalog?.fileName,
  };
}

/** Display only: export continues to use file/sourceUrl, never previewUrl. */
export function resolveDisplaySource(file: ThemeProjectFile): DisplaySource {
  if (file.file) return { kind: "file", file: file.file };
  const url = file.previewUrl ?? file.sourceUrl;
  return url ? { kind: "url", url } : { kind: "none" };
}
