import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SystemTemplateRecord } from "./types";

const state = vi.hoisted(() => ({ records: [] as SystemTemplateRecord[] }));
vi.mock("@/lib/theme/localDatabase", () => ({
  themeDatabaseStores: { systemTemplates: "templates" },
  withThemeDatabaseStore: async (_name: string, _mode: string, run: (store: unknown) => unknown) => run({
    getAll: () => [...state.records],
    put: (record: SystemTemplateRecord) => { state.records = [...state.records.filter((item) => item.id !== record.id), record]; },
  }),
}));
import { localSystemTemplateRepository as repository } from "./localRepository";

function record(id: string, bundleId: string, sortOrder: number, tags: string[] = []): SystemTemplateRecord {
  return { id, bundleId, title: id, baseTemplateId: "basic", platform: id.endsWith("ios") ? "ios" : "android", status: "published", visibility: "public", pricingType: "free", tags, sortOrder, createdAt: 1, updatedAt: 1, overrides: { colors: {}, uploads: {}, candidateSelections: {}, bubbleEdits: { geometry: {}, markers: {}, insets: {}, stretch: {}, flipX: {}, designs: {} } } };
}

describe("local system template order", () => {
  beforeEach(() => { state.records = [record("a-android", "a", 1), record("a-ios", "a", 1), record("b-android", "b", 2), record("default-android", "default", 3, ["default"])]; });

  it("paginates complete bundles with default first", async () => {
    const first = await repository.listPage({ limit: 2 });
    expect(first.items.map((item) => item.id)).toEqual(["default-android", "a-android", "a-ios"]);
    expect((await repository.listPage({ limit: 2, cursor: first.nextCursor })).items.map((item) => item.id)).toEqual(["b-android"]);
  });

  it("keeps the order after publication and rejects stale lists", async () => {
    await repository.reorder(["default", "b", "a"]);
    await repository.updatePublication("a", { status: "draft", visibility: "private" });
    expect([...new Set((await repository.list()).map((item) => item.bundleId))]).toEqual(["default", "b", "a"]);
    await expect(repository.reorder(["default", "a"])).rejects.toThrow();
  });

  it("places new bundles after default and preserves order when an existing bundle is saved", async () => {
    const source = record("new", "new", 0);
    await repository.save({ ...source, id: undefined, bundleId: undefined });
    expect((await repository.list()).map((item) => item.title)).toEqual(["default-android", "new", "a-android", "a-ios", "b-android"]);
    await repository.save({ ...state.records.find((item) => item.id === "b-android")!, title: "edited" });
    expect((await repository.list()).at(-1)?.title).toBe("edited");
  });
});
