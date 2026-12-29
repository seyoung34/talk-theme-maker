import type { BubbleBodyStyleMap } from "@/lib/theme/engineResult/compose/bodyStyle";
import type { CatalogUploadRef, SlotCandidateSelections, SlotColors, SlotUploadEntry, SlotUploadSource, SlotUploads } from "@/lib/theme/project/state";
import { parseCatalogAssetSelection } from "@/lib/theme/assetCatalog/registry";
import { normalizeThemeTemplateId, type ThemeTemplateId } from "@/lib/theme/templates";
import type { BubbleGeometry, Insets, Markers, StretchPoint, ThemePlatform } from "@/lib/theme/types";
import { parseBubbleGeometryMap } from "@/lib/theme/bubbleGeometry";
import { themeDatabaseStores, withThemeDatabaseStore } from "@/lib/theme/localDatabase";
import { deleteThumbnail } from "@/lib/theme/preview/thumbnailStore";
import type { BubbleDecorationSources, BubbleDesigns } from "@/lib/theme/bubbleBuilder";
import { assertValidTemplateName } from "@/lib/theme/templateName";
import { normalizeSourceSystemTemplateBundleId } from "@/lib/theme/templateOrigin";
import { buildRoleDraftFields, buildRoleDraftFieldsFromState, needsSideRoleDraft, readRoleDraftFromRecord, userTemplateRecordToThemeDraft, type RoleDraftRecordFields, type WithSideRoleDraft } from "@/lib/theme/role/persistence";
import { deleteRoleDraftSideRecords, readRoleDraftSideRecord, sideBinding, writeRoleDraftSideRecord } from "@/lib/theme/role/sideRecord";
import { readAiOrigin, type AiOrigin } from "@/lib/theme/engineResult/aiOrigin";

const storeName = themeDatabaseStores.userTemplates;

export type UserTemplateBubbleEdits = {
  geometry: Partial<Record<string, BubbleGeometry>>;
  markers: Partial<Record<string, Markers>>;
  insets: Partial<Record<string, Insets>>;
  stretch: Partial<Record<string, StretchPoint>>;
  // 나중에 추가된 필드다. 이전에 저장된 레코드에는 없으므로 normalizer가 `{}`로 승격한다.
  flipX?: Partial<Record<string, boolean>>;
};

export type UserTemplateRecord = RoleDraftRecordFields & {
  id: string;
  /** Optional engine job link; legacy IndexedDB records omit this field. */
  aiJobId?: string;
  aiOrigin?: AiOrigin;
  name: string;
  templateId: ThemeTemplateId;
  platform: ThemePlatform;
  createdAt: number;
  updatedAt: number;
  colors: SlotColors;
  uploads: SlotUploads;
  candidateSelections: SlotCandidateSelections;
  bubbleEdits: UserTemplateBubbleEdits;
  bubbleBodyStyle?: BubbleBodyStyleMap;
  bubbleDesigns?: BubbleDesigns;
  bubbleDecorationSources?: BubbleDecorationSources;
  /**
   * 이 작업이 시작된 시스템 템플릿의 bundle ID(집계용 출처). 원본을 수정 없이 썼다는 뜻이 아니다.
   * 저장 호출은 항상 명시해야 한다(`null` = 출처가 없거나 알 수 없음). 저장 함수에서 `undefined`는
   * 연결이 확인되지 않은 것으로 보고 `null`로 기록한다. 이 필드를 모르는 구버전 레코드를 읽을 때도 `null`이다. 근거 없는 기존 레코드를 특정 템플릿에 배정하지 않는다.
   */
  sourceSystemTemplateBundleId?: string | null;
};

export type UserTemplateSummary = Pick<UserTemplateRecord, "id" | "aiJobId" | "name" | "templateId" | "platform" | "createdAt" | "updatedAt"> & {
  uploadCount: number;
  colorCount: number;
};

export async function saveUserTemplate(record: Omit<UserTemplateRecord, "id" | "createdAt" | "updatedAt"> & Partial<Pick<UserTemplateRecord, "id" | "createdAt">>) {
  const existingId = record.id;
  const existing = existingId
    ? await withThemeDatabaseStore<UserTemplateRecord | undefined>(storeName, "readonly", (store) => store.get(existingId))
    : undefined;
  const name = assertValidTemplateName(record.name, existing?.name);
  const now = Date.now();
  // 출처는 호출자가 "이 작업이 어디서 시작됐는지"를 명시해야만 기록한다. undefined(전달되지 않음)는
  // 같은 레코드를 열어 출처를 복원했다는 연결이 확인되지 않은 것이므로, 같은 id의 기존 레코드가 있어도
  // 이어받지 않고 null(출처 미기록)로 둔다. 잘못 승계하는 것보다 비워 두는 쪽이 안전하다.
  const sourceSystemTemplateBundleId = normalizeSourceSystemTemplateBundleId(record.sourceSystemTemplateBundleId);
  const aiJobId = record.aiJobId ?? existing?.aiJobId;
  const candidateOrigin = readAiOrigin(record.aiOrigin ?? existing?.aiOrigin);
  const next: UserTemplateRecord = {
    ...record,
    aiJobId,
    aiOrigin: candidateOrigin?.jobId === aiJobId ? candidateOrigin : undefined,
    sourceSystemTemplateBundleId,
    name,
    id: record.id ?? `user-template:${now}`,
    createdAt: record.createdAt ?? now,
    updatedAt: now,
    uploads: normalizeIndexedDbOnlyUploads(record.uploads),
    bubbleBodyStyle: record.bubbleBodyStyle,
    bubbleDesigns: record.bubbleDesigns ?? {},
    bubbleDecorationSources: normalizeDecorationSources(record.bubbleDecorationSources),
  };
  // 구형 최상위 필드(위 값)를 계속 쓰면서 roleDraft를 함께 쓴다.
  const mirrorDraft = userTemplateRecordToThemeDraft({ ...next, bubbleEdits: normalizeBubbleEdits(next.bubbleEdits) });
  let roleFields: RoleDraftRecordFields;
  if (record.roleDraft) {
    // 편집기가 정본을 넘기면(읽기 플래그 켬) 그 정본을 그대로 쓴다. 같은 id를 덮어쓰든 새 id로 저장하든 숨겨진 role이 보존된다.
    roleFields = buildRoleDraftFieldsFromState(record.roleDraft, mirrorDraft, normalizeIndexedDbOnlyUploads);
  } else {
    // 정본이 없으면 같은 id의 같은 템플릿을 덮어쓸 때만 이전 레코드의 숨겨진 role을 이어받는다.
    const base = existing && existing.templateId === next.templateId ? readRoleDraftBase(existing) : undefined;
    roleFields = buildRoleDraftFields(mirrorDraft, next.platform, base);
  }
  const withRole: UserTemplateRecord = { ...next, ...roleFields };

  await withThemeDatabaseStore(storeName, "readwrite", (store) => store.put(withRole));
  // 본 레코드를 쓴 뒤에 따로 쓰고 실패해도 삼킨다(본 레코드의 성공·예외는 그대로).
  await writeRoleDraftSideRecord({ kind: "user-template", ownerId: withRole.id, binding: sideBinding.createdAt(withRole.createdAt), roleDraft: withRole.roleDraft });
  return withRole;
}

/**
 * 본 레코드에 쓸 수 있는 `roleDraft`가 없고(구버전이 덮어썼다) 읽기 플래그가 켜져 있으면 결속이 맞는 보조 레코드를 `sideRoleDraft`로 덧붙인다.
 * 목록(`listUserTemplateRecords`)은 카드 표시용이라 보조 레코드를 읽지 않는다.
 */
export async function getUserTemplate(id: string): Promise<WithSideRoleDraft<UserTemplateRecord> | null> {
  const record = await withThemeDatabaseStore<UserTemplateRecord | undefined>(storeName, "readonly", (store) => store.get(id));
  if (!record) return null;
  const normalized = normalizeUserTemplateRecord(record);
  if (!needsSideRoleDraft(normalized)) return normalized;
  const sideRoleDraft = await readRoleDraftSideRecord({ kind: "user-template", ownerId: normalized.id, binding: sideBinding.createdAt(normalized.createdAt) });
  return sideRoleDraft ? { ...normalized, sideRoleDraft } : normalized;
}

/**
 * 목록과 카드 렌더에 같은 레코드가 필요한 화면(`/template`)을 위한 단일 읽기 경로.
 * `getAll()`이 이미 전체 레코드를 돌려주므로, 여기서 받은 레코드를 재사용하면 같은 진입에서
 * `getUserTemplate()`으로 하나씩 다시 읽을 이유가 없다.
 */
export async function listUserTemplateRecords(): Promise<UserTemplateRecord[]> {
  const records = await withThemeDatabaseStore<UserTemplateRecord[]>(storeName, "readonly", (store) => store.getAll());
  return records.map(normalizeUserTemplateRecord).sort((a, b) => b.updatedAt - a.updatedAt);
}

export function toUserTemplateSummary(record: UserTemplateRecord): UserTemplateSummary {
  return {
    id: record.id,
    aiJobId: record.aiJobId,
    name: record.name,
    templateId: record.templateId,
    platform: record.platform,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    uploadCount: Object.values(record.uploads).reduce((count, entries) => count + (entries?.length ?? 0), 0),
    colorCount: Object.values(record.colors).filter(Boolean).length,
  };
}

function readRoleDraftBase(existing: UserTemplateRecord) {
  const normalized = normalizeUserTemplateRecord(existing);
  const read = readRoleDraftFromRecord({ ...normalized, draft: userTemplateRecordToThemeDraft(normalized) });
  return read.ok ? read.roleDraft : undefined;
}

function normalizeBubbleEdits(edits: UserTemplateBubbleEdits | undefined): UserTemplateBubbleEdits {
  return {
    geometry: parseBubbleGeometryMap(edits?.geometry),
    markers: edits?.markers ?? {},
    insets: edits?.insets ?? {},
    stretch: edits?.stretch ?? {},
    flipX: edits?.flipX ?? {},
  };
}

export function normalizeUserTemplateRecord(record: UserTemplateRecord): UserTemplateRecord {
  const templateId = normalizeThemeTemplateId(record.templateId);
  return {
    ...(templateId === record.templateId ? record : { ...record, templateId }),
    uploads: normalizeIndexedDbOnlyUploads(record.uploads),
    bubbleEdits: normalizeBubbleEdits(record.bubbleEdits),
    bubbleBodyStyle: record.bubbleBodyStyle,
    bubbleDesigns: record.bubbleDesigns ?? {},
    bubbleDecorationSources: normalizeDecorationSources(record.bubbleDecorationSources),
    // 필드가 없는 기존 레코드는 null(출처 미기록)로 읽는다. 다른 값으로 추정해 채우지 않는다.
    sourceSystemTemplateBundleId: normalizeSourceSystemTemplateBundleId(record.sourceSystemTemplateBundleId),
    aiOrigin: readAiOrigin(record.aiOrigin)?.jobId === record.aiJobId ? readAiOrigin(record.aiOrigin) : undefined,
  };
}

export async function deleteUserTemplate(id: string) {
  await withThemeDatabaseStore<undefined>(storeName, "readwrite", (store) => store.delete(id));
  await deleteRoleDraftSideRecords("user-template", [id]);
  await deleteThumbnail("local", id);
}

function normalizeIndexedDbOnlyUploads(uploads: SlotUploads): SlotUploads {
  const next: SlotUploads = {};

  for (const [slotId, entries] of Object.entries(uploads)) {
    if (!entries?.length) continue;
    const normalizedEntries = entries
      .map((entry) => normalizeIndexedDbOnlyUploadEntry(entry))
      .filter((entry): entry is SlotUploadEntry => Boolean(entry));
    if (normalizedEntries.length) next[slotId] = normalizedEntries;
  }

  return next;
}

function normalizeIndexedDbOnlyUploadEntry(entry: SlotUploadEntry): SlotUploadEntry | null {
  const file = isFileLike(entry.file) ? entry.file : undefined;
  const catalog = normalizeCatalogUploadRef(entry.catalog);
  // File도 catalog 참조도 없으면 그릴 것도 내보낼 것도 없다. 그때만 버린다.
  // 예전에는 File만 봤기 때문에, catalog 참조뿐인 항목이 저장 한 번에 조용히 사라졌다.
  if (!file && !catalog) return null;

  const normalized: SlotUploadEntry = {
    id: entry.id,
    ...(file ? { file } : {}),
    ...(catalog ? { catalog } : {}),
    ...(isSlotUploadSource(entry.source) ? { source: entry.source } : {}),
    ...(entry.bubbleGeometryByRole ? { bubbleGeometryByRole: parseBubbleGeometryMap(entry.bubbleGeometryByRole) } : {}),
  };

  if (entry.imageEdit) {
    normalized.imageEdit = {
      originalName: entry.imageEdit.originalName,
      originalSize: entry.imageEdit.originalSize,
      ...(isFileLike(entry.imageEdit.originalFile) ? { originalFile: entry.imageEdit.originalFile } : {}),
      editedAt: entry.imageEdit.editedAt,
      state: entry.imageEdit.state,
      ...(entry.imageEdit.target ? { target: entry.imageEdit.target } : {}),
    };
  }

  return normalized;
}

function isSlotUploadSource(value: unknown): value is SlotUploadSource {
  return value === "user" || value === "template" || value === "admin";
}

/**
 * IndexedDB에서 돌아온 catalog 참조를 검증한다.
 *
 * 저장된 값은 우리가 쓴 것이지만 스키마가 바뀐 뒤의 옛 레코드일 수 있다. 깨진 참조를 그대로
 * 살려 두면 나중에 export가 해석하지 못하는 항목이 되므로, 여기서 걸러 `null`을 준다 —
 * 그러면 File이 있는 항목은 File만으로 계속 동작한다.
 */
function normalizeCatalogUploadRef(value: SlotUploadEntry["catalog"]): CatalogUploadRef | undefined {
  if (!value || typeof value !== "object") return undefined;
  if (typeof value.fileName !== "string" || !value.fileName) return undefined;
  if (typeof value.mimeType !== "string" || !value.mimeType) return undefined;
  if (typeof value.size !== "number" || !Number.isFinite(value.size) || value.size < 0) return undefined;
  if (value.sourceScale !== 1 && value.sourceScale !== 2 && value.sourceScale !== 3) return undefined;
  if (typeof value.width !== "number" || !Number.isSafeInteger(value.width) || value.width <= 0) return undefined;
  if (typeof value.height !== "number" || !Number.isSafeInteger(value.height) || value.height <= 0) return undefined;
  if (value.pngSignatureVerified !== true) return undefined;
  let selection;
  try {
    selection = parseCatalogAssetSelection(value.selection);
  } catch {
    return undefined;
  }
  return {
    selection,
    fileName: value.fileName,
    mimeType: value.mimeType,
    size: value.size,
    sourceScale: value.sourceScale,
    width: value.width,
    height: value.height,
    pngSignatureVerified: true,
    ...(typeof value.legacyStoragePath === "string" && value.legacyStoragePath ? { legacyStoragePath: value.legacyStoragePath } : {}),
    // `previewUrl`은 10분짜리 Supabase 서명 URL이라 저장하지 않는다. 다시 열 때는
    // `legacyStoragePath`로 새로 서명한다. 읽기 경로에서도 되살리지 않아, 예전에 저장된
    // 레코드에 남아 있는 만료된 주소가 화면으로 올라오지 않는다.
  };
}

function isFileLike(value: unknown): value is File {
  return typeof File !== "undefined" && value instanceof File;
}

function normalizeDecorationSources(sources: BubbleDecorationSources | undefined): BubbleDecorationSources {
  return Object.fromEntries(Object.entries(sources ?? {}).filter((entry): entry is [string, File] => isFileLike(entry[1])));
}
