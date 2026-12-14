import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ rows: [] as unknown[], filters: [] as string[], selects: [] as string[], rpc: vi.fn(), single: null as unknown }));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({
  from: () => {
    const query = {
      select: (columns: string) => { state.selects.push(columns); return query; },
      order: () => query,
      limit: () => query,
      eq: () => query,
      or: (filter: string) => { state.filters.push(filter); return query; },
      maybeSingle: async () => ({ data: state.single, error: null }),
      then: (resolve: (result: unknown) => unknown) => Promise.resolve({ data: state.rows, error: null }).then(resolve),
    };
    return query;
  },
  rpc: state.rpc,
}) }));
import { systemTemplateRepository as repository } from "./supabaseRepository";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const bundle = (n: number, isDefault: boolean, order: number) => ({
  id: id(n), title: String(n), status: "published", visibility: "public", pricing_type: "free", tags: isDefault ? ["default"] : [], sort_order: order, is_default: isDefault, created_at: "2026-01-01", updated_at: "2026-01-01",
  system_template_variants: [{ id: id(n + 10), bundle_id: id(n), platform: "android", base_template_id: "basic", colors: {}, candidate_selections: {}, upload_refs: {}, created_at: "2026-01-01", updated_at: "2026-01-01" }],
});
beforeEach(() => { state.rows = []; state.filters = []; state.selects = []; state.single = null; state.rpc.mockReset(); });

describe("Supabase template ordering", () => {
  it("uses the last bundle cursor across default and regular pages", async () => {
    state.rows = [bundle(1, true, 2), bundle(2, false, 1)];
    const first = await repository.listPage({ limit: 1, publicOnly: true });
    expect(first.items.map((row) => row.bundleId)).toEqual([id(1)]);
    expect(first.nextCursor).toBe(`true|2|${id(1)}`);
    state.rows = [bundle(2, false, 1), bundle(3, false, 1)];
    const second = await repository.listPage({ limit: 1, cursor: first.nextCursor });
    expect(state.filters[0]).toContain("is_default.eq.false,");
    expect(second.nextCursor).toBe(`false|1|${id(2)}`);
    await repository.listPage({ cursor: second.nextCursor });
    expect(state.filters[1]).toContain(`sort_order.eq.1,id.lt.${id(2)}`);
  });
  it("passes IDs to the reorder RPC and propagates failures", async () => {
    state.rpc.mockResolvedValueOnce({ error: null }).mockResolvedValueOnce({ error: new Error("stale") });
    await repository.reorder([id(2), id(1)]);
    expect(state.rpc).toHaveBeenCalledWith("reorder_system_templates", { p_ids: [id(2), id(1)] });
    await expect(repository.reorder([id(1)])).rejects.toThrow("stale");
  });
  it("loads sort order in get", async () => {
    const row = bundle(1, false, 42);
    state.single = { ...row.system_template_variants[0], system_template_bundles: row };
    expect((await repository.get(id(11)))?.sortOrder).toBe(42);
    expect(state.selects[0]).toContain("tags,sort_order,created_at");
  });
});
