import type { createClient } from "@/lib/supabase/client";
import { isRoleDraftShape } from "@/lib/theme/role/persistence";
import type { RoleDraft } from "@/lib/theme/role/projection";
import { applyEditToStored } from "@/lib/theme/role/systemStore/applyEdit";
import type { SystemVariantRow } from "@/lib/theme/role/systemStore/classify";
import { buildSystemRoleDraft } from "@/lib/theme/role/systemStore/draft";
import { materializeVariants } from "@/lib/theme/role/systemStore/materialize";
import type { SystemStoreIds } from "@/lib/theme/role/systemStore/projection";
import { computeVariantSig, isRoleDraftFresh } from "@/lib/theme/role/systemStore/signature";
import { RoleAuthorityConflictError, RoleAuthorityUnavailableError } from "@/lib/theme/systemTemplates/saveRoleAuthorityErrors";
import type { SystemRoleSaveResult } from "@/lib/theme/systemTemplates/types";
import type { ThemePlatform } from "@/lib/theme/types";

/**
 * E2 PR-3a: 관리자 양쪽 저장 오케스트레이터(업로드 없는 변경만).
 * 순서는 `e2-implementation-plan.md` §1 표 그대로다.
 * 기준선 읽기 → after 계산 → materialize → 사전 CAS → bundle update(role 컬럼 제외)
 * → variant 패치(active 먼저, opposite 다음, 각각 `updated_at` CAS) → role_draft 재계산(마지막) → variant별 Storage 정리.
 * 업로드가 필요한 변경(pending-upload)은 쓰지 않고 `skipped`로 보고한다(PR-3b).
 */

type Client = ReturnType<typeof createClient>;
type State = { base: RoleDraft; overrides: Record<ThemePlatform, RoleDraft> };
type VariantColumn = "colors" | "candidate_selections" | "upload_refs" | "bubble_edits";

const platforms = ["android", "ios"] as const;
const baselineVariantColumns = "id,bundle_id,platform,base_template_id,colors,candidate_selections,bubble_edits,upload_refs,preview_metadata,updated_at";
const rowColumns = "id,bundle_id,platform,base_template_id,colors,candidate_selections,bubble_edits,upload_refs";
const bundleResultColumns = "id,title,description,status,visibility,pricing_type,price_amount,credit_cost,tags,created_at,updated_at";

export type BaselineVariantRow = SystemVariantRow & { id: string; platform: ThemePlatform; preview_metadata?: unknown; updated_at: string };

export type RoleSaveBaseline = {
  bundleId: string;
  /** DB가 준 `updated_at` 문자열을 가공 없이 보관한다(CAS 비교용). */
  rows: BaselineVariantRow[];
  before: State;
  ids: Partial<Record<ThemePlatform, SystemStoreIds>>;
  /** 저장된 role_draft가 신선해서 그대로 쓴 경우 true, 행에서 다시 분류했으면 false. */
  fresh: boolean;
};

type StoredRoleDraft = { schema: number; base: RoleDraft; overrides: Record<ThemePlatform, RoleDraft>; ids: Record<ThemePlatform, SystemStoreIds> };

function isStoredRoleDraft(value: unknown): value is StoredRoleDraft {
  const stored = value as StoredRoleDraft | null;
  return Boolean(stored && stored.schema === 1 && isRoleDraftShape(stored.base) && stored.overrides && isRoleDraftShape(stored.overrides.android) && isRoleDraftShape(stored.overrides.ios) && stored.ids?.android && stored.ids.ios);
}

/** bundle `role_draft*`와 variant 행(`updated_at` 포함)을 한 번에 읽어 저장 기준선을 만든다. 쓰기는 하지 않는다. */
export async function getRoleSaveBaseline(supabase: Client, bundleId: string): Promise<RoleSaveBaseline> {
  const [bundleResult, variantsResult] = await Promise.all([
    supabase.from("system_template_bundles").select("id,role_draft,role_draft_schema,role_draft_sigs").eq("id", bundleId).maybeSingle(),
    supabase.from("system_template_variants").select(baselineVariantColumns).eq("bundle_id", bundleId),
  ]);
  if (bundleResult.error) throw bundleResult.error;
  if (variantsResult.error) throw variantsResult.error;
  const bundle = bundleResult.data as unknown as { id: string; role_draft: unknown; role_draft_schema: number | null; role_draft_sigs: unknown } | null;
  const rows = (variantsResult.data ?? []) as unknown as BaselineVariantRow[];
  if (!bundle || !rows.length) throw new RoleAuthorityUnavailableError("저장된 bundle 또는 variant가 없습니다.");

  if (await isRoleDraftFresh(bundle, rows) && isStoredRoleDraft(bundle.role_draft)) {
    const { base, overrides, ids } = bundle.role_draft;
    return { bundleId, rows, before: { base, overrides }, ids, fresh: true };
  }
  try {
    const { draft } = buildSystemRoleDraft({ id: bundleId }, rows);
    return { bundleId, rows, before: { base: draft.base, overrides: draft.overrides }, ids: draft.ids, fresh: false };
  } catch (error) {
    throw new RoleAuthorityUnavailableError(error instanceof Error ? error.message : "role draft를 다시 분류하지 못했습니다.");
  }
}

export type RoleAuthoritySaveDeps = {
  /** 그 variant 패치가 성공한 뒤에만 부른다. 소유 접두 필터는 구현(`removeObsoleteSystemTemplateStorage`)이 한다. */
  cleanupVariantStorage(variantId: string, previous: { uploadRefs: unknown; previewMetadata: unknown }, next: { uploadRefs: unknown; previewMetadata: unknown }): Promise<void>;
};

export type RoleAuthoritySaveInput = {
  supabase: Client;
  bundleId: string;
  /** 편집 중인 활성 variant id. */
  variantId: string;
  platform: ThemePlatform;
  /** role 컬럼을 포함하지 않는 bundle 컬럼. */
  bundlePayload: Record<string, unknown>;
  editorRoleDraft: RoleDraft;
  editorBaseline: RoleDraft;
  propagateRoles?: readonly string[];
};

export type RoleAuthoritySaveOutput = {
  result: SystemRoleSaveResult;
  bundle: { id: string; title: string; description?: string | null; status: string; visibility: string; pricing_type: string; price_amount?: number | null; credit_cost?: number | null; tags: string[] | null; created_at: string; updated_at: string };
  /** 패치(있다면)를 반영한 활성 variant 행. */
  activeRow: BaselineVariantRow;
};

export async function runRoleAuthoritySave(input: RoleAuthoritySaveInput, deps: RoleAuthoritySaveDeps): Promise<RoleAuthoritySaveOutput> {
  const { supabase, bundleId, platform } = input;
  const baseline = await getRoleSaveBaseline(supabase, bundleId);
  const activeBaseline = baseline.rows.find((row) => row.id === input.variantId && row.platform === platform);
  if (!activeBaseline) throw new RoleAuthorityUnavailableError("활성 variant가 bundle에 없습니다.");

  const { after, changes } = applyEditToStored({ before: baseline.before, editorRoleDraft: input.editorRoleDraft, editorBaseline: input.editorBaseline, active: platform, propagateRoles: input.propagateRoles });
  const { patches, skipped } = materializeVariants({ before: baseline.before, after, rows: baseline.rows, ids: baseline.ids });

  // 사전 CAS: 쓰기 전에 기준선 이후 바뀐 곳이 없는지 한 번 더 본다(창을 좁히는 용도, 진짜 보호는 아래 조건부 update).
  const latest = await supabase.from("system_template_variants").select("id,updated_at").eq("bundle_id", bundleId);
  if (latest.error) throw latest.error;
  const latestRows = (latest.data ?? []) as unknown as { id: string; updated_at: string }[];
  const unchanged = latestRows.length === baseline.rows.length && baseline.rows.every((row) => latestRows.find((other) => other.id === row.id)?.updated_at === row.updated_at);
  if (!unchanged) throw new RoleAuthorityConflictError();

  // 이 아래부터 DB를 쓴다. role 컬럼은 건드리지 않는다(마지막 단계에서 재계산).
  const bundleResult = await supabase.from("system_template_bundles").update(input.bundlePayload).eq("id", bundleId).select(bundleResultColumns).single();
  if (bundleResult.error) throw bundleResult.error;
  if (!bundleResult.data) throw new Error("System template bundle was not saved.");
  const bundle = bundleResult.data as unknown as RoleAuthoritySaveOutput["bundle"];

  const newUpdatedAt: Partial<Record<ThemePlatform, string>> = {};
  for (const row of baseline.rows) newUpdatedAt[row.platform] = row.updated_at;
  const finalRows = new Map<ThemePlatform, BaselineVariantRow>(baseline.rows.map((row) => [row.platform, row]));
  const partial: SystemRoleSaveResult["partial"] = { ok: [], failed: [] };
  const patched: ThemePlatform[] = [];

  const opposite = platform === "android" ? "ios" : "android";
  for (const target of [platform, opposite] as const) {
    const patch = patches[target];
    const row = baseline.rows.find((candidate) => candidate.platform === target);
    if (!patch || !row) continue;
    const isActive = target === platform;
    const update = await supabase.from("system_template_variants")
      .update(patch).eq("id", row.id).eq("updated_at", row.updated_at).select("id,updated_at").maybeSingle();
    const written = update.data as unknown as { updated_at: string } | null;
    if (update.error || !written) {
      // 활성 쪽이 막히면 반대쪽은 쓰지 않는다. 활성 성공 후 반대 실패는 롤백 없이 partial로 보고한다(D-2).
      if (isActive) throw update.error ?? new RoleAuthorityConflictError();
      partial.failed.push({ platform: target, reason: update.error ? "error" : "cas-conflict", roles: changes.filter((change) => change.platform === target).map((change) => change.role) });
      continue;
    }
    partial.ok.push(target);
    patched.push(target);
    newUpdatedAt[target] = written.updated_at;
    finalRows.set(target, { ...row, ...(patch as Partial<Record<VariantColumn, unknown>>), updated_at: written.updated_at });
  }

  // 정본은 마지막에, 방금 쓴 행에서 다시 계산한다(D-4). 쓴 것이 없고 기준선이 신선했다면 이미 참이다.
  let roleDraftStale = false;
  if (patched.length > 0 || !baseline.fresh) roleDraftStale = !await refreshRoleDraft(supabase, bundleId);

  for (const target of patched) {
    const row = baseline.rows.find((candidate) => candidate.platform === target)!;
    const next = finalRows.get(target)!;
    await deps.cleanupVariantStorage(row.id, { uploadRefs: row.upload_refs ?? {}, previewMetadata: row.preview_metadata }, { uploadRefs: next.upload_refs ?? {}, previewMetadata: next.preview_metadata });
  }

  return {
    result: { ok: partial.failed.length === 0, partial, roleDraftStale, skipped, newUpdatedAt },
    bundle,
    activeRow: finalRows.get(platform)!,
  };
}

/** 두 행을 다시 읽어 재분류한다. 없는 플랫폼의 서명은 null. 실패는 삼키고 false를 돌려준다(저장은 이미 성공). */
async function refreshRoleDraft(supabase: Client, bundleId: string): Promise<boolean> {
  try {
    const result = await supabase.from("system_template_variants").select(rowColumns).eq("bundle_id", bundleId);
    if (result.error) throw result.error;
    const rows = (result.data ?? []) as unknown as SystemVariantRow[];
    const { draft } = buildSystemRoleDraft({ id: bundleId }, rows);
    const sigs: Record<ThemePlatform, string | null> = { android: null, ios: null };
    for (const platform of platforms) {
      const row = rows.find((candidate) => candidate.platform === platform);
      sigs[platform] = row ? await computeVariantSig(row) : null;
    }
    const update = await supabase.from("system_template_bundles").update({
      role_draft: draft, role_draft_schema: 1, role_draft_sigs: sigs,
      role_draft_built_by: "admin-save@1", role_draft_updated_at: new Date().toISOString(),
    }).eq("id", bundleId);
    if (update.error) throw update.error;
    return true;
  } catch (error) {
    console.warn("System role draft refresh failed; saved variants remain authoritative.", error);
    return false;
  }
}
