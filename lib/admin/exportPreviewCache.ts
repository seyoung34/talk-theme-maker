import type { ExportRow } from "./exportHistory";
import type { fetchExportPreview } from "./readExportPreview";

type Preview = Awaited<ReturnType<typeof fetchExportPreview>>;

export class ExportPreviewCache {
  private values = new Map<string, Preview>();
  private pending = new Map<string, { controller: AbortController; promise: Promise<Preview> }>();

  constructor(private capacity = 8) {}

  load(row: ExportRow, fetchPreview: typeof fetchExportPreview) {
    const { id, platform } = row;
    const cached = this.values.get(id);
    if (cached) {
      this.values.delete(id);
      this.values.set(id, cached);
      return Promise.resolve(cached);
    }
    const existing = this.pending.get(id);
    if (existing) return existing.promise;
    const controller = new AbortController();
    const promise = fetchPreview(`/api/admin/exports/${id}/preview`, platform, controller.signal).then(data => {
      controller.signal.throwIfAborted();
      for (const file of data.analysis.files) {
        if (file.file) file.previewUrl = URL.createObjectURL(file.file);
      }
      this.values.set(id, data);
      if (this.values.size > this.capacity) this.remove(this.values.keys().next().value!);
      return data;
    }).finally(() => {
      if (this.pending.get(id)?.controller === controller) this.pending.delete(id);
    });
    this.pending.set(id, { controller, promise });
    return promise;
  }

  cancelExcept(id?: string) {
    for (const [key, request] of this.pending) {
      if (key === id) continue;
      request.controller.abort();
      this.pending.delete(key);
    }
  }

  private remove(id: string) {
    for (const file of this.values.get(id)!.analysis.files) {
      if (file.previewUrl) URL.revokeObjectURL(file.previewUrl);
    }
    this.values.delete(id);
  }

  clear() {
    this.cancelExcept();
    for (const id of this.values.keys()) this.remove(id);
  }
}
