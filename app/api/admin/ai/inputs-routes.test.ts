import { beforeEach, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ auth: vi.fn(), from: vi.fn(), insert: vi.fn(), auditError: null as unknown, history: null as unknown, owner: null as string | null, historyOwner: "" }));
vi.mock("@/lib/supabase/auth", () => ({ getCurrentAdmin: m.auth }));
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: () => ({ from: m.from }) }));
import { GET } from "./jobs/[id]/inputs/route";

const id = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const actor = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const owner = "cccccccc-cccc-cccc-cccc-cccccccccccc";
const request = () => GET(new Request("https://example.test"), { params: Promise.resolve({ id }) });

beforeEach(() => {
  vi.clearAllMocks();
  m.auditError = null;
  m.owner = m.historyOwner = owner;
  m.history = { concept: "문장", title_ko: "제목", summary_ko: null, platform: "ios", latest_revision: 1, thread: [{ id: "revision", text: "수정" }] };
  m.auth.mockResolvedValue({ configured: true, user: { id: actor }, profile: { role: "admin" } });
  m.from.mockImplementation((table: string) => {
    let ownerFilter: unknown;
    const query = {
      select: () => query,
      eq: (column: string, value: unknown) => {
        if (column === "user_id") ownerFilter = value;
        return column === "kind" ? Promise.resolve({ data: [{ id: "revision", status: "refunded" }], error: null }) : query;
      },
      maybeSingle: () => Promise.resolve({ data: table === "generation_jobs" ? { user_id: m.owner, kind: "generate", cleanup_state: null, status: "settled", has_references: true } : ownerFilter === m.historyOwner ? m.history : null, error: null }),
      insert: m.insert.mockImplementation(() => Promise.resolve({ error: m.auditError })),
    };
    return query;
  });
});

it("rejects non-admin access before database reads", async () => {
  m.auth.mockResolvedValue({ configured: true, user: { id: actor }, profile: null });
  expect((await request()).status).toBe(403);
  expect(m.from).not.toHaveBeenCalled();
});

it("returns inputs and matched revision after recording the view", async () => {
  const response = await request();
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  expect(await response.json()).toMatchObject({ concept: "문장", thread: [{ job: { status: "refunded" } }] });
  expect(m.insert).toHaveBeenCalledWith({ actor_id: actor, operation: "inputs.viewed", job_id: id });
});

it("fails closed when audit fails and handles missing history", async () => {
  m.history = null;
  m.auditError = { message: "unavailable" };
  expect((await request()).status).toBe(503);
  m.auditError = null;
  expect(await (await request()).json()).toMatchObject({ concept: null, thread: [] });
});

it("refuses a job without an owner before reading its history", async () => {
  m.owner = null;
  expect((await request()).status).toBe(404);
  expect(m.from.mock.calls.map((call) => call[0])).toEqual(["generation_jobs"]);
  expect(m.insert).not.toHaveBeenCalled();
});

it("does not return history that belongs to another owner", async () => {
  m.historyOwner = actor;
  expect(await (await request()).json()).toMatchObject({ concept: null, title_ko: null, thread: [] });
});
