export const aiSettingNumbers = [
  "per_user_active",
  "per_user_daily",
  "global_active",
  "global_daily",
  "generate_cost",
  "revision_cost",
  "free_revisions_per_job",
  "daily_cost_usd",
] as const;
export type AiSettings = {
  enabled: boolean;
  allowlist_enabled: boolean;
  allowlist: string[];
} & Record<(typeof aiSettingNumbers)[number], number>;
export const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function validAiSettings(value: unknown): value is AiSettings {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const s = value as AiSettings;
  return (
    Object.keys(s).length === aiSettingNumbers.length + 3 &&
    typeof s.enabled === "boolean" &&
    typeof s.allowlist_enabled === "boolean" &&
    Array.isArray(s.allowlist) &&
    s.allowlist.length <= 500 &&
    s.allowlist.every((id) => typeof id === "string" && uuidPattern.test(id)) &&
    aiSettingNumbers.every(
      (key) =>
        typeof s[key] === "number" &&
        Number.isFinite(s[key]) &&
        s[key] >= 0 &&
        s[key] <= 1000000 &&
        (key === "daily_cost_usd" || Number.isInteger(s[key])),
    )
  );
}
export const aiJobFilters = [
  "all",
  "problems",
  "reserved",
  "running",
  "settled",
  "refunded",
  "failed",
  "reconciling",
  "moderation_blocked",
  "timeout",
  "deleted",
] as const;
export type AiJobRow = {
  id: string;
  engine_job_id: string | null;
  user_id: string;
  kind: string;
  status: string;
  error_code: string | null;
  cost_usd: number | null;
  created_at: string;
  cleanup_state: string | null;
  has_references?: boolean;
  title_ko?: string | null;
  concept_summary?: string | null;
  result_available?: boolean;
  /** 생성 이후 같은 사용자의 성공 export가 없다(추정). 확인하지 못했으면 값이 없다. */
  no_export_after?: boolean;
};
export type AiReferenceList = {
  jobId: string;
  brief: { styleTemplateId: string | null; quality: number | null; bubbleStructure: string | null };
  references: Array<{ index: number; use: string | null; mediaType: string; bytes: number }>;
};
