import { safeDiagnosticErrorCode } from "@/lib/admin/exportDiagnostics";
import { createAdminClient } from "@/lib/supabase/server";
import {
  createOpsEvent,
  isOpsEntityKind,
  isOpsEventType,
  isOpsSeverity,
  isOpsSource,
  type OpsEvent,
  type OpsDetailValue,
} from "@/lib/ops/events";
import type { EngineIncident } from "@/lib/ops/engineIncident";

export type ClaimedOpsNotification = {
  event: OpsEvent;
  attemptCount: number;
  leaseId: string;
};

export type OpsDeliveryStatus = "sent" | "retry" | "dead_letter";
export type OpsTelegramCommandUpdateClaim = "claimed" | "in_progress" | "duplicate";

export type OpsDailySummaryCounts = {
  signups: number;
  paymentsPaid: number;
  paymentsPaidAmount: number;
  paymentFailures: number;
  refundsCount: number;
  refundsAmount: number;
  refundsReviewRequired: number;
  exportsSucceeded: number;
  /** 사용자 취소(`build_cancelled`)는 빼고 `exportsCancelled`로 따로 센다. */
  exportsFailed: number;
  exportsCancelled: number;
  exportsPending: number;
  newInquiries: number;
  openInquiries: number;
  p1Issues: number;
  p2Issues: number;
  deadLetterNotifications: number;
};

export type OpsStatusSnapshot = {
  pendingExports: number;
  staleExports: number;
  pendingNotifications: number;
  retryNotifications: number;
  deadLetterNotifications: number;
  openInquiries: number;
  billingHolds: number;
  lastP1At: string | null;
};

export type OpsIssue = {
  eventId: string;
  eventType: OpsEvent["type"];
  severity: "P1" | "P2";
  occurredAt: string;
  entityKind?: NonNullable<OpsEvent["entity"]>["kind"];
  entityId?: string;
};

export type OpsInquiryIssue = {
  id: string;
  status: "open" | "answered";
  createdAt: string;
};

/**
 * 텔레그램 `/exports`가 보여 주는 Export 작업 한 건.
 *
 * 운영 채팅으로 나가는 값이라 **필요한 칸만 고르고, 고른 칸도 다시 거른다.** 사용자가 지은 테마 이름
 * (`file_name`, `export_name`), `user_id`, 자유 텍스트 `error`, 앱 식별자, builder 실행 이름은 조회조차
 * 하지 않는다. `error_code`는 텍스트 칸이라 저장 함수가 길이만 자르므로 코드 문자만 통과시킨다.
 */
export type OpsRecentExport = {
  id: string;
  createdAt: string;
  platform: string;
  status: string;
  stage: string;
  errorCode: string | null;
  durationMs: number | null;
  referencedFileCount: number;
};

const telegramDeliveryLeaseSeconds = 180;

export async function enqueueOpsEvent(event: OpsEvent): Promise<"inserted" | "duplicate"> {
  assertOpsEventEnums(event);
  const admin = createAdminClient();
  const { data, error } = await admin.rpc("enqueue_ops_event", {
    p_event_id: event.eventId,
    p_event_type: event.type,
    p_severity: event.severity,
    p_source: event.source,
    p_entity_kind: event.entity?.kind ?? null,
    p_entity_id: event.entity?.id ?? null,
    p_payload: {
      summary: event.summary,
      details: event.details,
      ...(event.adminPath ? { adminPath: event.adminPath } : {}),
    },
    p_dedupe_key: event.dedupeKey,
    p_occurred_at: event.occurredAt,
  });
  if (error) throw error;

  const result = Array.isArray(data) ? data[0] : data;
  if (result !== "inserted" && result !== "duplicate") throw new Error("invalid_ops_enqueue_result");
  return result;
}

export async function claimOpsNotificationBatch(input: { limit?: number; leaseSeconds?: number } = {}) {
  const admin = createAdminClient();
  const { data, error } = await admin.rpc("claim_ops_notification_batch", {
    p_limit: input.limit ?? 10,
    p_lease_seconds: input.leaseSeconds ?? telegramDeliveryLeaseSeconds,
  });
  if (error) throw error;

  const rows = Array.isArray(data) ? data : data ? [data] : [];
  return rows.map((row) => parseClaimedNotification(row));
}

export async function markOpsNotificationSent(input: {
  eventId: string;
  leaseId: string;
  providerMessageId: string | null;
}) {
  return updateOpsDelivery("mark_ops_notification_sent", {
    p_event_id: input.eventId,
    p_channel: "telegram",
    p_lease_id: input.leaseId,
    p_provider_message_id: input.providerMessageId,
  });
}

export async function markOpsNotificationRetry(input: {
  eventId: string;
  leaseId: string;
  errorCode: string;
  nextAttemptAt: string;
}) {
  return updateOpsDelivery("mark_ops_notification_retry", {
    p_event_id: input.eventId,
    p_channel: "telegram",
    p_lease_id: input.leaseId,
    p_error_code: input.errorCode,
    p_next_attempt_at: input.nextAttemptAt,
  });
}

export async function markOpsNotificationDeadLetter(input: {
  eventId: string;
  leaseId: string;
  errorCode: string;
}) {
  return updateOpsDelivery("mark_ops_notification_dead_letter", {
    p_event_id: input.eventId,
    p_channel: "telegram",
    p_lease_id: input.leaseId,
    p_error_code: input.errorCode,
  });
}

export async function requeueOpsNotification(input: { eventId: string; channel?: "telegram" }) {
  const admin = createAdminClient();
  const { data, error } = await admin.rpc("requeue_ops_notification", {
    p_event_id: input.eventId,
    p_channel: input.channel ?? "telegram",
  });
  if (error) throw error;
  const result = Array.isArray(data) ? data[0] : data;
  return result === true;
}

/** Claim one Telegram update before executing its command or sending a reply. */
export async function claimOpsTelegramCommandUpdate(updateId: number): Promise<OpsTelegramCommandUpdateClaim> {
  assertTelegramUpdateId(updateId);
  const admin = createAdminClient();
  const { data, error } = await admin.rpc("claim_ops_telegram_command_update", { p_update_id: updateId });
  if (error) throw error;
  const result = Array.isArray(data) ? data[0] : data;
  if (result !== "claimed" && result !== "in_progress" && result !== "duplicate") {
    throw new Error("invalid_ops_telegram_command_update_claim");
  }
  return result;
}

export async function markOpsTelegramCommandUpdateSent(input: { updateId: number; providerMessageId: string | null }) {
  assertTelegramUpdateId(input.updateId);
  const admin = createAdminClient();
  const { data, error } = await admin.rpc("mark_ops_telegram_command_update_sent", {
    p_update_id: input.updateId,
    p_provider_message_id: input.providerMessageId,
  });
  if (error) throw error;
  return (Array.isArray(data) ? data[0] : data) === true;
}

/** Release only a reply that was definitely not sent, so Telegram may retry it. */
export async function releaseOpsTelegramCommandUpdate(updateId: number) {
  assertTelegramUpdateId(updateId);
  const admin = createAdminClient();
  const { data, error } = await admin.rpc("release_ops_telegram_command_update", { p_update_id: updateId });
  if (error) throw error;
  return (Array.isArray(data) ? data[0] : data) === true;
}

export async function acknowledgeOpsTelegramCommandUpdate(input: { updateId: number; reason: string }) {
  assertTelegramUpdateId(input.updateId);
  if (!/^[a-z][a-z0-9_]{0,79}$/.test(input.reason)) throw new Error("invalid_ops_telegram_command_update_reason");
  const admin = createAdminClient();
  const { data, error } = await admin.rpc("acknowledge_ops_telegram_command_update", {
    p_update_id: input.updateId,
    p_reason: input.reason,
  });
  if (error) throw error;
  return (Array.isArray(data) ? data[0] : data) === true;
}

/**
 * 접수 중단 사건 상태는 `ops_events`의 고정 행 하나에 둔다(마이그레이션 없음). 전송 행을 만들지 않아
 * Telegram으로 나가지 않고, P3라 운영 이슈 목록·집계에서도 빠진다. `dedupe_key`는 낙관적 잠금 버전이다.
 */
const engineIncidentStateId = "engine.queue_paused:incident_state";

export async function loadEngineIncident(): Promise<{ incident: EngineIncident | null; outbox: OpsEvent[]; version: string | null }> {
  const { data, error } = await createAdminClient()
    .from("ops_events")
    .select("payload,dedupe_key")
    .eq("event_id", engineIncidentStateId)
    .maybeSingle();
  if (error) throw error;
  if (!isRecord(data)) return { incident: null, outbox: [], version: null };
  const payload = isRecord(data.payload) ? data.payload : {};
  const stored = payload.incident;
  const incident = isRecord(stored) && typeof stored.startedAt === "string" && Array.isArray(stored.alertIds)
    ? stored as EngineIncident
    : null;
  const outbox = Array.isArray(payload.outbox) ? payload.outbox as OpsEvent[] : [];
  return { incident, outbox, version: requireString(data.dedupe_key, "incident_version") };
}

/** 다른 관측이 먼저 저장했으면 아무것도 바꾸지 않고 `false`를 돌려준다. */
export async function saveEngineIncident(incident: EngineIncident | null, outbox: OpsEvent[], version: string | null) {
  const table = createAdminClient().from("ops_events");
  const values = { payload: { incident, outbox }, dedupe_key: crypto.randomUUID() };
  if (version === null) {
    const { error } = await table.insert({
      ...values,
      event_id: engineIncidentStateId,
      event_type: "engine.queue_paused",
      severity: "P3",
      source: "runtime",
      occurred_at: new Date().toISOString(),
    });
    if (error && error.code !== "23505") throw error;
    return !error;
  }
  const { data, error } = await table.update(values)
    .eq("event_id", engineIncidentStateId)
    .eq("dedupe_key", version)
    .select("event_id");
  if (error) throw error;
  return (data?.length ?? 0) > 0;
}

export async function getOpsDeliveries(eventIds: string[]): Promise<{ eventId: string; status: string }[]> {
  const { data, error } = await createAdminClient()
    .from("ops_notification_deliveries")
    .select("event_id,status")
    .eq("channel", "telegram")
    .in("event_id", eventIds);
  if (error) throw error;
  return (data as { event_id: string; status: string }[] | null ?? []).map((row) => ({ eventId: row.event_id, status: row.status }));
}

export async function isAiGenerationEnabled() {
  const { data, error } = await createAdminClient().from("generation_limits").select("enabled").eq("id", true).single();
  if (error) throw error;
  return (data as { enabled?: unknown } | null)?.enabled === true;
}

export async function getOpsDailySummary(input: { startAt: string; endAt: string }): Promise<OpsDailySummaryCounts> {
  const admin = createAdminClient();
  const { data, error } = await admin.rpc("get_ops_daily_summary", {
    p_start: input.startAt,
    p_end: input.endAt,
  });
  if (error) throw error;
  return parseOpsDailySummary(getRpcRow(data, "ops_daily_summary"));
}

export async function getOpsDailySummaryVisitorStatus(day: string) {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("ops_events")
    .select("payload")
    .eq("event_id", `ops.daily_summary:${day}`)
    .maybeSingle();
  if (error) throw error;
  if (!isRecord(data) || !isRecord(data.payload) || !isRecord(data.payload.details)) return undefined;
  const status = data.payload.details.visitorStatus;
  return typeof status === "string" ? status : undefined;
}

export async function getOpsStatusSnapshot(): Promise<OpsStatusSnapshot> {
  const admin = createAdminClient();
  const { data, error } = await admin.rpc("get_ops_status_snapshot", {});
  if (error) throw error;
  return parseOpsStatusSnapshot(getRpcRow(data, "ops_status_snapshot"));
}

export async function listRecentOpsIssues(input: { limit?: number } = {}) {
  const limit = Math.min(Math.max(Math.trunc(input.limit ?? 8), 1), 20);
  const admin = createAdminClient();
  const [events, inquiriesResult] = await Promise.all([
    listRecentOpsEvents({ limit }),
    admin
      .from("inquiries")
      .select("id,status,created_at")
      .in("status", ["open", "answered"])
      .order("updated_at", { ascending: false })
      .limit(limit),
  ]);
  if (inquiriesResult.error) throw inquiriesResult.error;

  return {
    events,
    inquiries: (inquiriesResult.data as unknown[] | null ?? []).map(parseOpsInquiryIssue),
  };
}

/** The console overview does not need the separate inquiry list used by Telegram /issues. */
export async function listRecentOpsEvents(input: { limit?: number } = {}): Promise<OpsIssue[]> {
  const limit = Math.min(Math.max(Math.trunc(input.limit ?? 8), 1), 20);
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("ops_events")
    .select("event_id,event_type,severity,occurred_at,entity_kind,entity_id")
    .in("severity", ["P1", "P2"])
    .order("occurred_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data as unknown[] | null ?? []).map(parseOpsIssue);
}

/** 이 목록 밖의 칸은 select하지 않는다 — 위 `OpsRecentExport` 설명 참고. */
export const opsRecentExportColumns = "id,created_at,platform,status,stage,error_code,duration_ms,referenced_asset_file_count";

export async function listRecentExportJobs(input: { limit?: number } = {}): Promise<OpsRecentExport[]> {
  const limit = Math.min(Math.max(Math.trunc(input.limit ?? 10), 1), 10);
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("export_jobs")
    .select(opsRecentExportColumns)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data as unknown[] | null ?? []).map(parseOpsRecentExport);
}

export function parseOpsRecentExport(row: unknown): OpsRecentExport {
  if (!isRecord(row)) throw new Error("invalid_ops_export_row");
  return {
    id: requireString(row.id, "export_id"),
    createdAt: requireTimestamp(row.created_at, "export_created_at"),
    platform: requireString(row.platform, "export_platform"),
    status: requireString(row.status, "export_status"),
    stage: requireString(row.stage, "export_stage"),
    errorCode: row.error_code === null || row.error_code === undefined ? null : safeDiagnosticErrorCode(row.error_code),
    durationMs: row.duration_ms === null || row.duration_ms === undefined ? null : parseCount(row.duration_ms, "export_duration_ms"),
    referencedFileCount: row.referenced_asset_file_count === null || row.referenced_asset_file_count === undefined
      ? 0
      : parseCount(row.referenced_asset_file_count, "export_referenced_asset_file_count"),
  };
}

async function updateOpsDelivery(
  functionName: "mark_ops_notification_sent" | "mark_ops_notification_retry" | "mark_ops_notification_dead_letter",
  args: Record<string, unknown>,
) {
  const admin = createAdminClient();
  const { data, error } = await admin.rpc(functionName, args);
  if (error) throw error;
  const result = Array.isArray(data) ? data[0] : data;
  return result === true;
}

function parseClaimedNotification(row: unknown): ClaimedOpsNotification {
  if (!isRecord(row)) throw new Error("invalid_ops_notification_row");
  const eventId = requireString(row.event_id, "event_id");
  const eventType = requireValue(row.event_type, isOpsEventType, "event_type");
  const severity = requireValue(row.severity, isOpsSeverity, "severity");
  const source = requireValue(row.source, isOpsSource, "source");
  const entityKind = row.entity_kind === null || row.entity_kind === undefined
    ? undefined
    : requireValue(row.entity_kind, isOpsEntityKind, "entity_kind");
  const entityId = row.entity_id === null || row.entity_id === undefined
    ? undefined
    : requireString(row.entity_id, "entity_id");
  const payload = parsePayload(row.payload);
  const event = createOpsEvent({
    eventId,
    type: eventType,
    severity,
    source,
    occurredAt: requireString(row.occurred_at, "occurred_at"),
    ...(entityKind && entityId ? { entity: { kind: entityKind, id: entityId } } : {}),
    summary: payload.summary,
    details: payload.details,
    dedupeKey: requireString(row.dedupe_key, "dedupe_key"),
    adminPath: payload.adminPath,
  });

  const attemptCount = row.attempt_count;
  if (typeof attemptCount !== "number" || !Number.isSafeInteger(attemptCount) || attemptCount < 1) {
    throw new Error("invalid_ops_notification_attempt_count");
  }
  const leaseId = requireString(row.lease_id, "lease_id");
  return { event, attemptCount, leaseId };
}

function parseOpsDailySummary(row: unknown): OpsDailySummaryCounts {
  if (!isRecord(row)) throw new Error("invalid_ops_daily_summary_row");
  return {
    signups: parseCount(row.signups, "signups"),
    paymentsPaid: parseCount(row.payments_paid, "payments_paid"),
    paymentsPaidAmount: parseCount(row.payments_paid_amount, "payments_paid_amount"),
    paymentFailures: parseCount(row.payment_failures, "payment_failures"),
    refundsCount: parseCount(row.refunds_count, "refunds_count"),
    refundsAmount: parseCount(row.refunds_amount, "refunds_amount"),
    refundsReviewRequired: parseCount(row.refunds_review_required, "refunds_review_required"),
    exportsSucceeded: parseCount(row.exports_succeeded, "exports_succeeded"),
    exportsFailed: parseCount(row.exports_failed, "exports_failed"),
    // 마이그레이션 적용 전의 RPC에는 이 열이 없다. 배포 순서가 어긋나도 요약 전체가 죽지 않게 0으로 읽는다.
    exportsCancelled: row.exports_cancelled === undefined ? 0 : parseCount(row.exports_cancelled, "exports_cancelled"),
    exportsPending: parseCount(row.exports_pending, "exports_pending"),
    newInquiries: parseCount(row.new_inquiries, "new_inquiries"),
    openInquiries: parseCount(row.open_inquiries, "open_inquiries"),
    p1Issues: parseCount(row.p1_issues, "p1_issues"),
    p2Issues: parseCount(row.p2_issues, "p2_issues"),
    deadLetterNotifications: parseCount(row.dead_letter_notifications, "dead_letter_notifications"),
  };
}

function parseOpsStatusSnapshot(row: unknown): OpsStatusSnapshot {
  if (!isRecord(row)) throw new Error("invalid_ops_status_snapshot_row");
  return {
    pendingExports: parseCount(row.pending_exports, "pending_exports"),
    staleExports: parseCount(row.stale_exports, "stale_exports"),
    pendingNotifications: parseCount(row.pending_notifications, "pending_notifications"),
    retryNotifications: parseCount(row.retry_notifications, "retry_notifications"),
    deadLetterNotifications: parseCount(row.dead_letter_notifications, "dead_letter_notifications"),
    openInquiries: parseCount(row.open_inquiries, "open_inquiries"),
    billingHolds: parseCount(row.billing_holds, "billing_holds"),
    lastP1At: parseNullableTimestamp(row.last_p1_at, "last_p1_at"),
  };
}

function parseOpsIssue(row: unknown): OpsIssue {
  if (!isRecord(row)) throw new Error("invalid_ops_issue_row");
  const eventId = requireString(row.event_id, "event_id");
  const eventType = requireValue(row.event_type, isOpsEventType, "event_type");
  const severity = row.severity === "P1" || row.severity === "P2" ? row.severity : null;
  if (!severity) throw new Error("invalid_ops_issue_severity");
  const entityKind = row.entity_kind === null || row.entity_kind === undefined
    ? undefined
    : requireValue(row.entity_kind, isOpsEntityKind, "entity_kind");
  const entityId = row.entity_id === null || row.entity_id === undefined
    ? undefined
    : requireString(row.entity_id, "entity_id");
  return {
    eventId,
    eventType,
    severity,
    occurredAt: requireTimestamp(row.occurred_at, "occurred_at"),
    ...(entityKind ? { entityKind } : {}),
    ...(entityId ? { entityId } : {}),
  };
}

function parseOpsInquiryIssue(row: unknown): OpsInquiryIssue {
  if (!isRecord(row)) throw new Error("invalid_ops_inquiry_issue_row");
  const status = row.status === "open" || row.status === "answered" ? row.status : null;
  if (!status) throw new Error("invalid_ops_inquiry_issue_status");
  return {
    id: requireString(row.id, "inquiry_id"),
    status,
    createdAt: requireTimestamp(row.created_at, "inquiry_created_at"),
  };
}

function getRpcRow(value: unknown, name: string) {
  if (Array.isArray(value)) {
    if (value.length !== 1) throw new Error(`invalid_${name}_result`);
    return value[0];
  }
  return value;
}

function parseCount(value: unknown, field: string) {
  const parsed = typeof value === "number"
    ? value
    : typeof value === "string" && /^\d+$/.test(value)
      ? Number(value)
      : NaN;
  if (!Number.isSafeInteger(parsed) || parsed < 0) throw new Error(`invalid_ops_${field}`);
  return parsed;
}

function assertTelegramUpdateId(value: number) {
  if (!Number.isSafeInteger(value) || value < 0) throw new Error("invalid_ops_telegram_update_id");
}

function requireTimestamp(value: unknown, field: string) {
  if (typeof value !== "string" || !Number.isFinite(Date.parse(value))) {
    throw new Error(`invalid_ops_${field}`);
  }
  return value;
}

function parseNullableTimestamp(value: unknown, field: string) {
  if (value === null || value === undefined) return null;
  return requireTimestamp(value, field);
}

function assertOpsEventEnums(event: OpsEvent) {
  if (!isOpsEventType(event.type)) throw new Error("invalid_ops_event_type");
  if (!isOpsSeverity(event.severity)) throw new Error("invalid_ops_event_severity");
  if (!isOpsSource(event.source)) throw new Error("invalid_ops_event_source");
  if (event.entity && !isOpsEntityKind(event.entity.kind)) throw new Error("invalid_ops_event_entity_kind");
}

function parsePayload(value: unknown) {
  if (!isRecord(value)) throw new Error("invalid_ops_notification_payload");
  const summary = requireString(value.summary, "payload.summary");
  const details = isRecord(value.details) ? parseDetails(value.details) : {};
  const adminPath = typeof value.adminPath === "string" && /^\/admin(?:\/|$)/.test(value.adminPath)
    ? value.adminPath
    : undefined;
  return { summary, details, adminPath };
}

function parseDetails(value: Record<string, unknown>) {
  const details: Record<string, OpsDetailValue> = {};
  for (const [key, item] of Object.entries(value)) {
    if (typeof item === "string" || typeof item === "number" || typeof item === "boolean" || item === null) {
      details[key] = item;
    }
  }
  return details;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function requireString(value: unknown, field: string) {
  if (typeof value !== "string" || !value.trim()) throw new Error(`invalid_ops_notification_${field}`);
  return value;
}

function requireValue<T>(value: unknown, predicate: (candidate: unknown) => candidate is T, field: string): T {
  if (!predicate(value)) throw new Error(`invalid_ops_notification_${field}`);
  return value;
}
