import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ auth: vi.fn(), from: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/auth", () => ({ getCurrentAdmin: mocks.auth }));
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: () => ({ from: mocks.from }) }));

import { GET as getList } from "./route";
import { GET as getDetail } from "./[id]/route";

const userId = "11111111-2222-4333-8444-555555555555";
const list = (query: string) => getList(new Request(`http://test/api/admin/customers${query}`));
const detail = (id = userId) => getDetail(new Request("http://test"), { params: Promise.resolve({ id }) });

type Call = [method: string, ...args: unknown[]];
let calls: Record<string, Call[]>;
let tables: Record<string, { data: unknown; error?: unknown; count?: number }>;

/** 체이닝을 기록하고, await 하면 테이블별 결과를 돌려주는 가짜 쿼리. */
function query(table: string) {
  const log = (calls[table] ??= []);
  const result = { error: null, ...(tables[table] ?? { data: [] }) };
  const builder: Record<string, unknown> = {
    then: (resolve: (value: unknown) => unknown) => Promise.resolve(result).then(resolve),
    maybeSingle: async () => result,
  };
  for (const method of ["select", "eq", "ilike", "in", "order", "limit"]) {
    builder[method] = (...args: unknown[]) => { log.push([method, ...args]); return builder; };
  }
  return builder;
}

beforeEach(() => {
  vi.resetAllMocks();
  calls = {};
  tables = {};
  mocks.from.mockImplementation(query);
  mocks.auth.mockResolvedValue({ configured: true, user: { id: "admin" }, profile: {} });
});
afterEach(() => { vi.restoreAllMocks(); });

describe("admin customers API 권한", () => {
  it.each([
    [{ configured: true, user: null }, 401],
    [{ configured: true, user: { id: "user" }, profile: null }, 403],
  ])("관리자가 아니면 DB를 읽지 않고 %#번째 상태로 막는다", async (auth, status) => {
    mocks.auth.mockResolvedValue(auth);

    for (const response of [await list("?q=ab"), await list("?view=review"), await detail()]) expect(response.status).toBe(status);
    expect(mocks.from).not.toHaveBeenCalled();
  });
});

describe("GET /api/admin/customers", () => {
  it("짧은 검색어는 조회하지 않는다", async () => {
    expect((await list("?q=a")).status).toBe(400);
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it("이메일 부분 검색은 와일드카드를 글자로 취급한다", async () => {
    tables.profiles = { data: [{ user_id: userId, email: "a_b@example.com", created_at: "2026-12-01T00:00:00Z" }] };

    const response = await list(`?q=${encodeURIComponent("a_b%*")}`);

    expect(calls.profiles).toContainEqual(["ilike", "email", "%a\\_b\\%%"]);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await response.json()).toEqual({ customers: [{ userId, email: "a_b@example.com", createdAt: "2026-12-01T00:00:00Z" }], truncated: false });
  });

  it("UUID는 정확히 일치하는 사용자를 찾는다", async () => {
    await list(`?q=${userId}`);

    expect(calls.profiles).toContainEqual(["eq", "user_id", userId]);
    expect(calls.profiles.some(([method]) => method === "ilike")).toBe(false);
  });

  it("환불 검토 목록에 이메일을 붙이고 전체 건수를 돌려준다", async () => {
    tables.payments = { count: 3, data: [{ id: "p1", user_id: userId, order_id: "o1", provider: "groble", amount: 5000, refund_amount: 1000, credits: 5, status: "paid", refunded_at: null, updated_at: "2026-12-01T00:00:00Z" }] };
    tables.profiles = { data: [{ user_id: userId, email: "buyer@example.com" }] };

    const body = await (await list("?view=review")).json();

    expect(calls.payments).toContainEqual(["eq", "refund_status", "review_required"]);
    expect(body.total).toBe(3);
    expect(body.reviews[0]).toMatchObject({ userId, email: "buyer@example.com", refundAmount: 1000 });
  });

  it("조회 실패를 빈 목록으로 바꾸지 않고 원문을 숨긴다", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    tables.payments = { data: null, error: { message: "secret detail" } };

    const response = await list("?view=review");

    expect(response.status).toBe(500);
    expect(await response.text()).not.toContain("secret detail");
  });
});

describe("GET /api/admin/customers/[id]", () => {
  beforeEach(() => {
    tables.profiles = { data: { user_id: userId, email: "buyer@example.com", provider: "google", created_at: "2026-11-01T00:00:00Z" } };
  });

  it("UUID가 아니면 조회하지 않고, 프로필이 없으면 404다", async () => {
    expect((await detail("nope")).status).toBe(400);
    expect(mocks.from).not.toHaveBeenCalled();
    tables.profiles = { data: null };
    expect((await detail()).status).toBe(404);
  });

  it("한 사용자의 잔액·원장·결제·작업·문의를 20건씩 모은다", async () => {
    tables.credit_balances = { data: { balance: 7, billing_hold: true, billing_hold_reason: "play_refund_shortfall" } };
    tables.credit_ledger = { data: [{ id: "l1", amount: -1, type: "export", reason: "android", created_at: "2026-12-02T00:00:00Z" }] };
    tables.payments = { data: [{ id: "p1", order_id: "o1", provider: "groble", amount: 5000, credits: 5, status: "paid", refund_status: "none", refund_amount: 0, created_at: "2026-12-01T00:00:00Z" }] };
    tables.play_purchases = { data: [{ id: "g1", transaction_id: "t1", price: "1100", currency: "KRW", units: 1, state: "reversed", unrecovered_units: 1, granted_at: "2026-12-03T00:00:00Z" }] };
    tables.generation_jobs = { data: [{ id: "j1", kind: "generate", status: "failed", credit_cost: 2, is_free_revision: false, error_code: "engine", created_at: "2026-12-02T00:00:00Z" }] };
    tables.export_jobs = { data: [{ id: "e1", platform: "ios", status: "succeeded", stage: "done", credit_cost: 1, error_code: null, created_at: "2026-12-02T00:00:00Z" }] };
    tables.inquiries = { data: [{ id: "q1", category: "payment", title: "환불 문의", status: "open", created_at: "2026-12-02T00:00:00Z" }] };

    const { customer } = await (await detail()).json();

    expect(customer.balance).toEqual({ balance: 7, billingHold: true, billingHoldReason: "play_refund_shortfall" });
    expect(customer.payments.map((payment: { id: string }) => payment.id)).toEqual(["g1", "p1"]);
    expect(customer.payments[0]).toMatchObject({ provider: "play", refundStatus: "review_required", amount: 1100 });
    for (const key of ["ledger", "generationJobs", "exportJobs", "inquiries"]) expect(customer[key]).toHaveLength(1);
    for (const table of ["credit_ledger", "payments", "play_purchases", "generation_jobs", "export_jobs", "inquiries"]) {
      expect(calls[table]).toContainEqual(["eq", "user_id", userId]);
      expect(calls[table]).toContainEqual(["limit", 20]);
    }
    expect(JSON.stringify(calls)).not.toContain("raw_payload");
  });

  it("한 영역이라도 실패하면 부분 결과를 내지 않는다", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    tables.export_jobs = { data: null, error: { message: "permission denied" } };

    expect((await detail()).status).toBe(500);
  });
});
