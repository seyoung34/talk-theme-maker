import "server-only";
import { isAdminAssetListSortKey, type AssetListQuery } from "../adminAssetList";
import { readUsageSummary } from "./adminAssetUsage";
import { createAdminClient } from "@/lib/supabase/server";
import { canonicalAdminAssetToCandidate, mapCanonicalAdminAssetRow, type AdminAssetCandidate } from "@/lib/theme/adminAssets";
import { toAdminAssetListItem, type AdminAssetListItem, type AdminAssetListPayload } from "@/lib/theme/adminAssetList";
import { adminLogicalAssetId, canonicalVariantKey } from "@/lib/theme/assetCatalog/logicalAssetId";
import { buildPickerThumbnailIndex, filterPickerThumbnailRowsForCurrentAssets, type PickerThumbnailAssetRef, type PickerThumbnailIndex, type PickerThumbnailRow } from "@/lib/theme/assetCatalog/pickerThumbnails";
import { getR2PreviewOrigin } from "@/lib/theme/assetCatalog/previewUrl";
import { themeAssetsBucketName } from "@/lib/theme/remoteAssets";
import type { AdminAssetPlatform } from "@/lib/theme/adminAssetDomain";
import type { ThemePlatform } from "@/lib/theme/types";


export const allowedAssetKinds = new Set(["background", "icon", "bubble", "profile", "launcher", "passcode"]);

/** `asset_kind`가 비어 있는 옛 행. backfill 전에도 관리자가 찾을 수 있어야 한다. */
export const legacyAssetKind = "legacy";

const pageSize = 60;
const uuid = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
const timestamp = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;
const columns = { created: "created_at", updated: "updated_at", title: "title" } as const;
type Position = { id: string; value: string };
type Options = Omit<AssetListQuery, "cursor"> & { position?: Position };

export function parseListOptions(params: URLSearchParams): Options | null {
  const sort = params.get("sort") ?? "created";
  const direction = params.get("direction") ?? "desc";
  const filter = params.get("filter") ?? "all";
  const search = (params.get("search") ?? "").trim();
  if (!isAdminAssetListSortKey(sort) || (direction !== "asc" && direction !== "desc") ||
    (filter !== "all" && filter !== "linked" && filter !== "unlinked" && filter !== "unknown" && filter !== "missing" && filter !== "hidden") ||
    search.length > 100 || search.includes("\0")) return null;
  const assetId = params.get("assetId");
  if (assetId !== null && !uuid.test(assetId)) return null;
  const cursor = params.get("cursor");
  const options: Options = { sort, direction, search, filter, assetId: assetId ?? undefined };
  if (cursor === null) return options;
  try {
    if (cursor.length > 8192) return null;
    const [key, order, value, id] = JSON.parse(Buffer.from(cursor, "base64url").toString());
    if (key !== sort || order !== direction || typeof value !== "string" || value.includes("\0") ||
      typeof id !== "string" || !uuid.test(id) ||
      (sort !== "title" && (!timestamp.test(value) || !Number.isFinite(Date.parse(value))))) return null;
    return { ...options, position: { id, value } };
  } catch {
    return null;
  }
}

// PostgREST quoted values escape both double quotes and backslashes.
function quote(value: string) {
  return '"' + value.replace(/["\\]/g, "\\$&") + '"';
}

/** 목록에 필요한 것만. `storage_path`는 썸네일 없는 에셋의 폴백 서명에만 쓰고 응답에는 넣지 않는다. */
const listFields = [
  "id",
  "slot_role",
  "platform",
  "asset_kind",
  "analysis",
  "bubble_adjustment",
  "title",
  "file_name",
  "mime_type",
  "storage_path",
  "asset_object_id",
  "enabled",
  "created_at",
  "updated_at",
  "admin_asset_targets(id,asset_id,platform,slot_role,target_kind,priority,enabled)",
  "admin_asset_bubble_specs(asset_id,android_markers,ios_insets,ios_stretch,geometry)",
  "admin_asset_variants(id,asset_id,platform,storage_path,asset_object_id,file_name,mime_type)",
];
const listSelect = listFields.join(",");
const catalogSelect = listFields.filter(field => field !== "analysis" && field !== "bubble_adjustment" &&
  !field.startsWith("admin_asset_bubble_specs")).join(",");

type ListRow = { id: string; title: string; created_at: string; updated_at: string };

/** Shared initial-page/API loader; caller must authorize the administrator first. */
export async function readAdminAssetList(assetKind: string, options: Options = { sort: "created", direction: "desc", filter: "all", search: "" }): Promise<AdminAssetListPayload> {
  const admin = createAdminClient();
  const { rows, total, nextCursor } = await readListRows(admin, assetKind, options);
  const candidates = rows.map((row) => canonicalAdminAssetToCandidate(mapCanonicalAdminAssetRow(row)));
  
  // 썸네일과 등록 여부는 같은 행에서 나온다. 한 번만 읽고 둘로 나눈다 — 따로 읽으면
  // 두 표시가 서로 다른 시점의 registry를 보고 어긋날 수 있다.
  const catalogRows = await readActiveCatalogRows(admin, candidates);
  const thumbnails = catalogRows && getR2PreviewOrigin() ? buildPickerThumbnailIndex(catalogRows) : {};
  const catalogIndex = catalogRows ? toCatalogRowIndex(catalogRows) : undefined;
  const needsFallback = candidates.filter((candidate) => !pickThumbnailUrl(thumbnails, candidate.id));
  const signedUrls = await createSignedUrlMap(admin, needsFallback.map((candidate) => candidate.storagePath));
  
  const items: AdminAssetListItem[] = candidates.map((candidate) => {
    const thumbnailUrl = pickThumbnailUrl(thumbnails, candidate.id);
    return toAdminAssetListItem(candidate, {
      ...(thumbnailUrl ? { thumbnailUrl } : {}),
      ...(thumbnailUrl ? {} : { previewUrl: signedUrls.get(candidate.storagePath) }),
      ...(catalogIndex ? catalogStatus(candidate, catalogIndex) : {}),
    });
  });
  
  return { items, total, nextCursor, truncated: Boolean(nextCursor) };
}

async function readListRows(admin: ReturnType<typeof createAdminClient>, kind: string, options: Options) {
  const { filter, sort, direction, search } = options;
  const column = columns[sort];
  const ascending = direction === "asc";
  const direct = filter === "all" || filter === "hidden";
  const summary = direct || filter === "missing" ? null : await readUsageSummary();
  const uncertain = summary && (!summary.complete || summary.unknownReferences > 0);
  const matches: ListRow[] = [];
  let position = options.position;
  let total = 0;
  // Derived filters need the same reference and platform rules as the cards.
  // Only the first page counts all matches. Later pages stop after one extra hit.
  const size = summary ? 500 : pageSize + 1;
  const fields = summary ? "id,title,created_at,updated_at" : filter === "missing" ? catalogSelect : listSelect;
  for (;;) {
    const base = admin.from("admin_assets").select(fields,
      direct && !position ? { count: "exact" } : {});
    const query = kind === legacyAssetKind ? base.is("asset_kind", null) : base.eq("asset_kind", kind);
    if (filter === "hidden") query.eq("enabled", false);
    if (options.assetId) query.eq("id", options.assetId);
    if (search) {
      // PostgreSQL ***= treats the entire remaining regex as literal, including *, % and _.
      const literal = quote("***=" + search);
      query.or(["title", "file_name", "storage_path", "slot_role"].map(key => key + ".imatch." + literal).join(","));
    }
    if (position) {
      const value = quote(position.value);
      query.or(`${column}.${ascending ? "gt" : "lt"}.${value},and(${column}.eq.${value},id.lt.${position.id})`);
    }
    const { data, error, count } = await query.order(column, { ascending }).order("id", { ascending: false }).range(0, size - 1);
    if (error) throw error;
    const batch = (data ?? []) as unknown as ListRow[];
    if (direct) {
      matches.push(...batch);
      total = count ?? batch.length;
      break;
    }
    let selected = batch;
    if (summary) {
      selected = batch.filter(row => summary.counts[row.id] ? filter === "linked" : filter === (uncertain ? "unknown" : "unlinked"));
    } else {
      const assets = batch.map(row => canonicalAdminAssetToCandidate(mapCanonicalAdminAssetRow(row)));
      const catalog = await readActiveCatalogRows(admin, assets);
      if (!catalog) throw new Error("Catalog unavailable");
      const index = toCatalogRowIndex(catalog);
      selected = batch.filter((_, i) => !catalogStatus(assets[i], index).catalogRegistered);
    }
    total += selected.length;
    matches.push(...selected.slice(0, Math.max(0, pageSize + 1 - matches.length)));
    if (batch.length < size || (options.position && matches.length > pageSize)) break;
    const last = batch[batch.length - 1];
    position = { id: last.id, value: last[column] };
  }
  const page = matches.slice(0, pageSize);
  const last = page[page.length - 1];
  const nextCursor = matches.length > pageSize
    ? Buffer.from(JSON.stringify([sort, direction, last[column], last.id])).toString("base64url")
    : undefined;
  let rows: unknown[] = page;
  if (!direct && page.length) {
    const { data, error } = await admin.from("admin_assets").select(listSelect).in("id", page.map(row => row.id));
    if (error) throw error;
    const byId = new Map(((data ?? []) as unknown as ListRow[]).map(row => [row.id, row]));
    rows = page.map(row => byId.get(row.id)).filter(Boolean);
  }
  return { rows, nextCursor, total: options.position ? undefined : total };
}

/**
 * 이 목록에 실린 에셋의 **현재** catalog object 행.
 *
 * `filterPickerThumbnailRowsForCurrentAssets`로 거르는 것이 핵심이다. 논리 ID만 보면 재저장으로
 * 버려진 옛 revision의 active 행까지 잡힌다. 재저장은 `asset_object_id`를 비우므로
 * (`adminAssets.ts`), 그 뒤 게시가 끊기면 **쓸 수 없는 옛 행만 남는데** 그것을 "등록됨"으로 읽으면
 * 복구가 필요한 카드에서 배지와 재게시 버튼이 사라진다.
 *
 * 실패하면 `undefined`를 돌려준다. 목록을 막지 않되 "등록됨"으로도 속이지 않는다.
 */
async function readActiveCatalogRows(
  admin: ReturnType<typeof createAdminClient>,
  assets: readonly PickerThumbnailAssetRef[],
): Promise<PickerThumbnailRow[] | undefined> {
  if (!assets.length) return [];
  try {
    const { data, error } = await admin
      .from("theme_asset_objects")
      .select("id,logical_asset_id,variant_key,r2_previews")
      .eq("status", "active")
      .in("logical_asset_id", assets.map((asset) => adminLogicalAssetId(asset.id)));
    if (error) throw error;
    return filterPickerThumbnailRowsForCurrentAssets(data ?? [], assets);
  } catch (error) {
    console.warn("Admin asset catalog lookup failed; falling back to signed originals.", JSON.stringify(serializeError(error)));
    return undefined;
  }
}

/**
 * 이 에셋이 **모든 대상 플랫폼에서** catalog로 나갈 수 있는가.
 *
 * 논리 ID 하나에 `canonical`/`android`/`ios` 행이 함께 달리므로, 행이 하나라도 있으면 등록으로
 * 치면 **절반만 게시된 에셋이 완료로 보인다.** 그 경우 나머지 플랫폼은 조용히 legacy 경로로
 * 떨어지는데 카드에는 배지가 없어 고칠 방법이 사라진다.
 *
 * 판정 규칙은 export가 실제로 고르는 방식(`findMatchingCatalogRef`)을 그대로 따른다.
 *   - 그 플랫폼 전용본이 있으면 → 그 variant 포인터에 같은 플랫폼 행이 있어야 한다.
 *     canonical로 대체하지 않는다. 두 바이트가 다를 수 있어 export도 대체하지 않는다.
 *   - 없으면 → 부모 포인터에 `canonical` 또는 그 플랫폼 행이 있어야 한다.
 *
 * 부모 canonical이 없는 빌더 후보는 정상 상태다. 그래서 부모를 항상 요구하지 않고, 전용본이
 * 없는 플랫폼에 대해서만 본다.
 */
function catalogStatus(asset: AdminAssetCandidate, index: CatalogRowIndex) {
  // 행은 **자기 논리 에셋 안에서만** 센다. 행 id로만 찾으면 다른 에셋의 행이 포인터가 같다는
  // 이유로 잡힐 수 있다.
  const byRowId = index.get(adminLogicalAssetId(asset.id));

  const missingPlatforms = requiredPlatforms(asset).filter((platform) => {
    const variant = (asset.variants ?? []).find((item) => item.platform === platform);
    if (variant) return !(variant.assetObjectId && byRowId?.get(variant.assetObjectId) === platform);
    if (!asset.assetObjectId || !byRowId) return true;
    const variantKey = byRowId.get(asset.assetObjectId);
    return variantKey !== canonicalVariantKey && variantKey !== platform;
  });
  return { catalogRegistered: !missingPlatforms.length, missingPlatforms };
}

/**
 * 이 에셋이 catalog로 나가야 하는 플랫폼.
 *
 * `asset.platform`은 `selectRepresentativeTarget`이 고른 **타깃 하나**의 값이라 실제 적용 범위보다
 * 좁을 수 있다. 타깃이 여럿이면(예: exact_role은 android, kind 타깃은 ios) 대표만 보고 판정할 때
 * 반대 플랫폼의 누락을 놓치고 배지가 사라진다. export는 매칭되는 타깃마다 판정하므로 여기서도
 * 타깃에서 도출한다.
 *
 * `enabled`로 거르지 않는다. export의 판정(`getAdminAssetCandidateMatchRank`)이 그 컬럼을 보지
 * 않기 때문이다 — "과거 운영 토글의 잔여 컬럼"이라 플랫폼/타깃 종류만 근거로 삼는다. 여기서만
 * 걸러 내면 꺼진 타깃의 플랫폼이 등록 판정에서 빠지는데, export는 그 플랫폼을 그대로 골라
 * legacy로 떨어뜨린다. 카드에는 배지가 없어 복구할 길이 사라진다.
 *
 * 타깃이 하나도 없는 legacy 행은 export도 `asset.platform`으로 타깃을 하나 지어내므로
 * (`resolveMatchTargets`) 같은 폴백을 쓴다.
 */
function requiredPlatforms(asset: AdminAssetCandidate): ThemePlatform[] {
  const fromTargets = (asset.targets ?? []).flatMap((target) => expandPlatform(target.platform));
  return Array.from(new Set(fromTargets.length ? fromTargets : expandPlatform(asset.platform)));
}

function expandPlatform(platform: AdminAssetPlatform): ThemePlatform[] {
  return platform === "all" ? ["android", "ios"] : [platform];
}

/** `logical_asset_id` → (행 `id` → `variant_key`). */
type CatalogRowIndex = ReadonlyMap<string, ReadonlyMap<string, string>>;

function toCatalogRowIndex(rows: readonly PickerThumbnailRow[]): CatalogRowIndex {
  const index = new Map<string, Map<string, string>>();
  for (const row of rows) {
    if (typeof row.id !== "string" || typeof row.variant_key !== "string") continue;
    const logicalAssetId = typeof row.logical_asset_id === "string" ? row.logical_asset_id : "";
    if (!logicalAssetId) continue;
    const byRowId = index.get(logicalAssetId) ?? new Map<string, string>();
    byRowId.set(row.id, row.variant_key);
    index.set(logicalAssetId, byRowId);
  }
  return index;
}

/**
 * 관리 목록의 타일은 canonical 축소본을 쓴다.
 *
 * 피커와 달리 플랫폼을 고르는 화면이 아니다. 플랫폼별 차이는 상세에서 본다.
 */
function pickThumbnailUrl(index: PickerThumbnailIndex, adminAssetId: string): string | undefined {
  const byVariant = index[adminAssetId];
  return byVariant?.[canonicalVariantKey] ?? byVariant?.android ?? byVariant?.ios;
}

function serializeError(error: unknown) {
  if (error instanceof Error) return { name: error.name, message: error.message };
  if (error && typeof error === "object") {
    const value = error as Record<string, unknown>;
    return { message: value.message, code: value.code, details: value.details, hint: value.hint, status: value.status };
  }
  return { message: String(error) };
}

async function createSignedUrlMap(
  admin: ReturnType<typeof createAdminClient>,
  paths: readonly string[],
): Promise<ReadonlyMap<string, string>> {
  const uniquePaths = Array.from(new Set(paths.filter(Boolean)));
  if (!uniquePaths.length) return new Map();
  const { data, error } = await admin.storage.from(themeAssetsBucketName).createSignedUrls(uniquePaths, 60 * 10);
  if (error) throw error;
  const urls = new Map<string, string>();
  for (const item of data ?? []) {
    if (item.path && item.signedUrl) urls.set(item.path, item.signedUrl);
  }
  return urls;
}

