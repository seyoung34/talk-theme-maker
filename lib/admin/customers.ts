import "server-only";
import { createAdminClient } from "@/lib/supabase/server";
import type { AdminCustomerDetail, AdminCustomerSearch, AdminRefundReviewList } from "./customerTypes";

/**
 * 고객 상세 조회. 페이지·API가 관리자임을 확인한 뒤에만 부른다(service role, 캐시 없음).
 *
 * 개인정보 최소화: 지원에 필요한 열만 고른다. 결제 원문(`raw_payload`)·영수증 URL·표시 이름·
 * 프로필 사진·내보낸 파일 이름은 읽지 않는다.
 */

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const searchLimit = 20;
const recentLimit = 20;
const reviewLimit = 100;

export const isCustomerId = (value: string) => uuidPattern.test(value);

/** 검색어가 형식에 맞으면 `null`, 아니면 사용자에게 보여줄 사유. */
export function validateCustomerQuery(query: string) {
  if (query.length < 2) return "이메일 두 글자 이상 또는 사용자 UUID를 입력해 주세요.";
  if (query.length > 254) return "검색어가 너무 깁니다.";
  return null;
}

/** `ilike` 와일드카드를 글자 그대로 찾게 한다. PostgREST는 `*`도 `%`로 읽으므로 지운다. */
function toLikePattern(query: string) {
  return `%${query.replaceAll("*", "").replace(/[\\%_]/g, "\\$&")}%`;
}

export async function searchAdminCustomers(query: string): Promise<AdminCustomerSearch> {
  const select = createAdminClient().from("profiles").select("user_id,email,created_at");
  const filtered = isCustomerId(query) ? select.eq("user_id", query) : select.ilike("email", toLikePattern(query));
  const { data, error } = await filtered.order("created_at", { ascending: false }).limit(searchLimit + 1);
  if (error) throw error;
  const rows = data ?? [];
  return {
    customers: rows.slice(0, searchLimit).map((row) => ({ userId: row.user_id, email: row.email, createdAt: row.created_at })),
    truncated: rows.length > searchLimit,
  };
}

export async function listRefundReviews(): Promise<AdminRefundReviewList> {
  const admin = createAdminClient();
  const { data, error, count } = await admin
    .from("payments")
    .select("id,user_id,order_id,provider,amount,refund_amount,credits,status,refunded_at,updated_at", { count: "exact" })
    .eq("refund_status", "review_required")
    .order("updated_at", { ascending: false })
    .limit(reviewLimit);
  if (error) throw error;
  const rows = data ?? [];

  const emails = new Map<string, string>();
  if (rows.length > 0) {
    const profiles = await admin.from("profiles").select("user_id,email").in("user_id", [...new Set(rows.map((row) => row.user_id))]);
    if (profiles.error) throw profiles.error;
    for (const profile of profiles.data ?? []) emails.set(profile.user_id, profile.email);
  }

  return {
    total: count ?? rows.length,
    reviews: rows.map((row) => ({
      id: row.id,
      userId: row.user_id,
      email: emails.get(row.user_id) ?? null,
      orderId: row.order_id,
      provider: row.provider,
      amount: row.amount,
      refundAmount: row.refund_amount,
      credits: row.credits,
      status: row.status,
      refundedAt: row.refunded_at,
      updatedAt: row.updated_at,
    })),
  };
}

/** 프로필이 없으면 `null`. 어느 한 조회라도 실패하면 던진다 — 빈 목록을 "기록 없음"으로 보이지 않게. */
export async function loadAdminCustomerDetail(userId: string): Promise<AdminCustomerDetail | null> {
  const admin = createAdminClient();
  const profile = await admin.from("profiles").select("user_id,email,provider,created_at").eq("user_id", userId).maybeSingle();
  if (profile.error) throw profile.error;
  if (!profile.data) return null;

  const recent = (table: string, columns: string) =>
    admin.from(table).select(columns).eq("user_id", userId).order("created_at", { ascending: false }).limit(recentLimit);

  const [balance, ledger, payments, playPurchases, generationJobs, exportJobs, inquiries] = await Promise.all([
    admin.from("credit_balances").select("balance,billing_hold,billing_hold_reason").eq("user_id", userId).maybeSingle(),
    recent("credit_ledger", "id,amount,type,reason,created_at"),
    recent("payments", "id,order_id,provider,amount,credits,status,refund_status,refund_amount,created_at"),
    // Play 구매에는 created_at이 없다. 지급 시각이 없는 대기 건이 가장 최근이라 앞에 온다.
    admin.from("play_purchases").select("id,transaction_id,price,currency,units,state,unrecovered_units,granted_at")
      .eq("user_id", userId).order("granted_at", { ascending: false }).limit(recentLimit),
    recent("generation_jobs", "id,kind,status,credit_cost,is_free_revision,error_code,created_at"),
    recent("export_jobs", "id,platform,status,stage,credit_cost,error_code,created_at"),
    recent("inquiries", "id,category,title,status,created_at"),
  ]);
  for (const result of [balance, ledger, payments, playPurchases, generationJobs, exportJobs, inquiries]) {
    if (result.error) throw result.error;
  }

  // 열 목록을 문자열로 넘긴 조회는 행 타입이 추론되지 않아 여기서 한 번만 좁힌다.
  const rows = <T,>(result: { data: unknown }) => (result.data ?? []) as T[];

  const paymentRows = rows<{ id: string; order_id: string; provider: string; amount: number; credits: number; status: string; refund_status: string; refund_amount: number; created_at: string }>(payments)
    .map((row) => ({
      id: row.id, orderId: row.order_id, provider: row.provider, amount: row.amount, currency: "KRW", credits: row.credits,
      status: row.status, refundStatus: row.refund_status, refundAmount: row.refund_amount, createdAt: row.created_at,
    }));
  const playRows = rows<{ id: string; transaction_id: string; price: number; currency: string; units: number; state: string; unrecovered_units: number; granted_at: string | null }>(playPurchases)
    .map((row) => ({
      id: row.id, orderId: row.transaction_id, provider: "play", amount: Number(row.price), currency: row.currency, credits: row.units,
      status: row.state,
      refundStatus: row.unrecovered_units > 0 ? "review_required" : row.state === "reversed" ? "refunded" : "none",
      refundAmount: row.state === "reversed" ? Number(row.price) : 0,
      createdAt: row.granted_at,
    }));
  const time = (value: string | null) => (value ? Date.parse(value) : Number.MAX_SAFE_INTEGER);

  return {
    profile: { userId: profile.data.user_id, email: profile.data.email, provider: profile.data.provider, createdAt: profile.data.created_at },
    balance: {
      balance: balance.data?.balance ?? 0,
      billingHold: balance.data?.billing_hold ?? false,
      billingHoldReason: balance.data?.billing_hold_reason ?? null,
    },
    ledger: rows<{ id: string; amount: number; type: string; reason: string; created_at: string }>(ledger)
      .map((row) => ({ id: row.id, amount: row.amount, type: row.type, reason: row.reason, createdAt: row.created_at })),
    payments: [...paymentRows, ...playRows].sort((a, b) => time(b.createdAt) - time(a.createdAt)).slice(0, recentLimit),
    generationJobs: rows<{ id: string; kind: string; status: string; credit_cost: number; is_free_revision: boolean; error_code: string | null; created_at: string }>(generationJobs)
      .map((row) => ({ id: row.id, kind: row.kind, status: row.status, creditCost: row.credit_cost, isFreeRevision: row.is_free_revision, errorCode: row.error_code, createdAt: row.created_at })),
    exportJobs: rows<{ id: string; platform: string; status: string; stage: string | null; credit_cost: number; error_code: string | null; created_at: string }>(exportJobs)
      .map((row) => ({ id: row.id, platform: row.platform, status: row.status, stage: row.stage, creditCost: row.credit_cost, errorCode: row.error_code, createdAt: row.created_at })),
    inquiries: rows<{ id: string; category: string; title: string; status: string; created_at: string }>(inquiries)
      .map((row) => ({ id: row.id, category: row.category, title: row.title, status: row.status, createdAt: row.created_at })),
  };
}
