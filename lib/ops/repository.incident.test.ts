import { beforeEach, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({ insert: vi.fn(), select: vi.fn(), eq: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({
  createAdminClient: () => ({
    from: () => ({
      insert: m.insert,
      update: () => ({ eq: (...first: unknown[]) => { m.eq(...first); return { eq: (...second: unknown[]) => { m.eq(...second); return { select: m.select }; } }; } }),
    }),
  }),
}));
import { saveEngineIncident } from "./repository";

beforeEach(() => vi.clearAllMocks());

it("reports whether the versioned update matched a row", async () => {
  m.select.mockResolvedValueOnce({ data: [{ event_id: "state" }], error: null });
  expect(await saveEngineIncident(null, [], "v1")).toBe(true);
  expect(m.eq).toHaveBeenCalledWith("dedupe_key", "v1");
  m.select.mockResolvedValueOnce({ data: [], error: null });
  expect(await saveEngineIncident(null, [], "stale")).toBe(false);
});

it("treats a duplicate first insert as a conflict and throws other errors", async () => {
  m.insert.mockResolvedValueOnce({ error: null });
  expect(await saveEngineIncident(null, [], null)).toBe(true);
  m.insert.mockResolvedValueOnce({ error: { code: "23505" } });
  expect(await saveEngineIncident(null, [], null)).toBe(false);
  m.insert.mockResolvedValueOnce({ error: { code: "42501" } });
  await expect(saveEngineIncident(null, [], null)).rejects.toMatchObject({ code: "42501" });
});
