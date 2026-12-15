import type { SystemTemplateDeleteResult, SystemTemplateRepository } from "@/lib/theme/systemTemplates/repository";
import { normalizeSystemTemplateVisibility, type RemoteSlotUploads, type SystemTemplateMetadataRecord, type SystemTemplateRecord, type SystemTemplateSaveInput, type SystemTemplateSummary } from "@/lib/theme/systemTemplates/types";
import type { ThemePlatform } from "@/lib/theme/types";
import { themeDatabaseStores, withThemeDatabaseStore } from "@/lib/theme/localDatabase";
import { assertValidTemplateName } from "@/lib/theme/templateName";

const storeName = themeDatabaseStores.systemTemplates;

export const localSystemTemplateRepository: SystemTemplateRepository = {
  async getFreshRoleViews() { return null; },
  async list() {
    const records = await withThemeDatabaseStore<SystemTemplateRecord[]>(storeName, "readonly", (store) => store.getAll());
    return records.map(toSummary).sort(compareTemplates);
  },

  async listPage(options = {}) {
    const records = (await withThemeDatabaseStore<SystemTemplateRecord[]>(storeName, "readonly", (store) => store.getAll()))
      .filter((record) => !options.publicOnly || (record.status === "published" && record.visibility === "public"))
      .map(toSummary)
      .sort(compareTemplates);
    const start = Math.max(0, Number(options.cursor) || 0);
    const limit = Math.min(30, Math.max(1, options.limit ?? 12));
    const bundleIds = [...new Set(records.map((record) => record.bundleId ?? record.id))];
    const selected = new Set(bundleIds.slice(start, start + limit));
    const items = records.filter((record) => selected.has(record.bundleId ?? record.id));
    return { items, nextCursor: start + limit < bundleIds.length ? String(start + limit) : undefined };
  },

  async getMetadata(id: string) {
    const record = await withThemeDatabaseStore<SystemTemplateRecord | undefined>(storeName, "readonly", (store) => store.get(id));
    return record ? toMetadataRecord(record) : null;
  },

  async getVariantMetadataByBundle(bundleId: string, platform: ThemePlatform) {
    const records = await withThemeDatabaseStore<SystemTemplateRecord[]>(storeName, "readonly", (store) => store.getAll());
    const record = records.find((candidate) => (candidate.bundleId ?? candidate.id) === bundleId && candidate.platform === platform);
    return record ? toMetadataRecord(record) : null;
  },

  async get(id: string) {
    const record = await withThemeDatabaseStore<SystemTemplateRecord | undefined>(storeName, "readonly", (store) => store.get(id));
    return record ? { ...record, visibility: normalizeSystemTemplateVisibility(record.visibility) } : null;
  },

  async hydrateUploads(uploadRefs: RemoteSlotUploads) {
    void uploadRefs;
    return {};
  },

  async prewarmUploads() {
    // 로컬(dev) 저장소는 IndexedDB에서 바로 읽으므로 서명 URL을 쓰지 않는다.
  },

  async save(input: SystemTemplateSaveInput) {
    const now = Date.now();
    const existing = await withThemeDatabaseStore<SystemTemplateRecord[]>(storeName, "readonly", (store) => store.getAll());
    const sameBundle = existing.find((record) => (record.bundleId ?? record.id) === (input.bundleId ?? input.id));
    const { legacyTitle, ...recordInput } = input;
    const record: SystemTemplateRecord = {
      ...recordInput,
      title: assertValidTemplateName(input.title, legacyTitle),
      id: input.id ?? `system-template:${now}:${Math.random().toString(36).slice(2, 8)}`,
      bundleId: input.bundleId ?? input.id ?? `system-template-bundle:${now}:${Math.random().toString(36).slice(2, 8)}`,
      createdAt: input.createdAt ?? now,
      updatedAt: now,
      sortOrder: sameBundle ? (sameBundle.sortOrder ?? -sameBundle.updatedAt) : Math.min(0, ...existing.map((record) => record.sortOrder ?? -record.updatedAt)) - 1,
    };
    await withThemeDatabaseStore(storeName, "readwrite", (store) => store.put(record));
    return record;
  },

  async reorder(bundleIds) {
    const records = await withThemeDatabaseStore<SystemTemplateRecord[]>(storeName, "readonly", (store) => store.getAll());
    const ids = new Set(records.map((record) => record.bundleId ?? record.id));
    if (ids.size !== bundleIds.length || new Set(bundleIds).size !== ids.size || bundleIds.some((id) => !ids.has(id))) throw new Error("Template list changed.");
    await Promise.all(records.map((record) => withThemeDatabaseStore(storeName, "readwrite", (store) => store.put({ ...record, sortOrder: bundleIds.indexOf(record.bundleId ?? record.id) }))));
  },

  async updatePublication(bundleId, input) {
    const records = await withThemeDatabaseStore<SystemTemplateRecord[]>(storeName, "readonly", (store) => store.getAll());
    const now = Date.now();
    let updated = false;
    for (const record of records) {
      if ((record.bundleId ?? record.id) !== bundleId) continue;
      await withThemeDatabaseStore(storeName, "readwrite", (store) => store.put({
        ...record,
        status: input.status,
        visibility: input.visibility,
        updatedAt: now,
      }));
      updated = true;
    }
    if (!updated) throw new Error("System template bundle was not updated.");
  },

  async updateTags(bundleId, tags) {
    const records = await withThemeDatabaseStore<SystemTemplateRecord[]>(storeName, "readonly", (store) => store.getAll());
    const now = Date.now();
    let updated = false;
    for (const record of records) {
      if ((record.bundleId ?? record.id) !== bundleId) continue;
      await withThemeDatabaseStore(storeName, "readwrite", (store) => store.put({
        ...record,
        tags,
        updatedAt: now,
      }));
      updated = true;
    }
    if (!updated) throw new Error("System template bundle tags were not updated.");
  },

  async regeneratePreviewMetadata() {
    // 로컬(dev) 저장소는 previewMetadata를 별도 보관하지 않으므로 재계산이 필요 없다.
  },

  async delete(id: string) {
    const record = await withThemeDatabaseStore<SystemTemplateRecord | undefined>(storeName, "readonly", (store) => store.get(id));
    if (!record) return emptyDeleteResult(false);
    await withThemeDatabaseStore<undefined>(storeName, "readwrite", (store) => store.delete(id));
    return emptyDeleteResult(true);
  },

  async deleteBundle(bundleId: string) {
    const records = await withThemeDatabaseStore<SystemTemplateRecord[]>(storeName, "readonly", (store) => store.getAll());
    const matches = records.filter((record) => (record.bundleId ?? record.id) === bundleId);
    if (!matches.length) return emptyDeleteResult(false);
    await Promise.all(matches.map((record) => withThemeDatabaseStore<undefined>(storeName, "readwrite", (store) => store.delete(record.id))));
    return emptyDeleteResult(true);
  },
};

function emptyDeleteResult(deleted: boolean): SystemTemplateDeleteResult {
  return { deleted, storageCleanupFailed: false, bundleCleanupFailed: false };
}

function toSummary(record: SystemTemplateRecord): SystemTemplateSummary {
  return {
    id: record.id,
    bundleId: record.bundleId ?? record.id,
    title: record.title,
    description: record.description,
    baseTemplateId: record.baseTemplateId,
    platform: record.platform,
    status: record.status,
    visibility: normalizeSystemTemplateVisibility(record.visibility),
    pricingType: record.pricingType,
    priceAmount: record.priceAmount,
    creditCost: record.creditCost,
    tags: record.tags,
    sortOrder: record.sortOrder,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    uploadCount: Object.values(record.overrides.uploads).reduce((count, entries) => count + (entries?.length ?? 0), 0),
    colorCount: Object.values(record.overrides.colors).filter(Boolean).length,
    colors: record.overrides.colors,
    candidateSelections: record.overrides.candidateSelections,
    uploadRefs: {},
    previewMetadata: { colors: {}, refs: {} },
  };
}

function compareTemplates(a: SystemTemplateSummary, b: SystemTemplateSummary) {
  return Number(b.tags.includes("default")) - Number(a.tags.includes("default"))
    || (a.sortOrder ?? -a.updatedAt) - (b.sortOrder ?? -b.updatedAt)
    || (b.bundleId ?? b.id).localeCompare(a.bundleId ?? a.id);
}

function toMetadataRecord(record: SystemTemplateRecord): SystemTemplateMetadataRecord {
  return {
    ...record,
    visibility: normalizeSystemTemplateVisibility(record.visibility),
    overrides: {
      ...record.overrides,
      uploadRefs: {},
    },
  };
}
