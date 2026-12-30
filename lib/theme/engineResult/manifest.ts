import { iosSectionTitleSlotId } from "@/lib/theme/project/iosSectionTitle";
import { readColorIntent, readColorIntentNotes, type EngineColorIntent } from "@/lib/theme/engineResult/colorIntent";
import { getThemeSlots } from "@/lib/theme/templates";
import type { ThemePlatform, ThemeSlotKind } from "@/lib/theme/types";

/**
 * 엔진(factory-v2)이 끝난 작업에서 내주는 결과 매니페스트의 타입과 검증.
 *
 * 계약 원본은 factory-v2의 `src/contracts/engine-result.ts`(zod)와 `docs/decisions/0020`이다.
 * 이 저장소에는 `zod`가 없고 Workers 번들에 의존성을 늘리지 않으려고, 같은 규칙을 손으로 쓴 타입 가드로 옮겼다.
 * 선택 필드의 추가는 `version`을 올리지 않는다(결정 0021). 필드를 지우거나 필수로 바꾸거나 의미를 바꿀 때만 `version`이 오르므로
 * 여기서는 `version === 1`만 받고, 모르는 선택 필드는 버린다.
 *
 * 아직 어떤 화면·라우트에서도 부르지 않는다(합치기 2단계). 엔진 호출·말풍선 합성은 이 파일의 범위가 아니다.
 */

export const ENGINE_RESULT_VERSION = 1;

/** 변경 메타데이터는 기존 매니페스트 파서와 독립적으로 읽는다. */
export function readManifestChanges(raw: unknown): { since: number; slotIds: string[] } | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (!Number.isSafeInteger(r.changedSince) || (r.changedSince as number) < 1 || !Array.isArray(r.changedSlotIds) || r.changedSlotIds.length > 300) return null;
  const parsed = parseEngineResultManifest(raw);
  if (!parsed.ok) return null;
  const ids = new Set([...parsed.manifest.slots.ios, ...parsed.manifest.slots.android].map((s) => s.slotId));
  if (!r.changedSlotIds.every((id) => typeof id === "string" && ids.has(id))) return null;
  return { since: r.changedSince as number, slotIds: [...new Set(r.changedSlotIds as string[])] };
}

export const engineBubbleRoles = ["bubble_me_1", "bubble_me_2", "bubble_you_1", "bubble_you_2"] as const;
export type EngineBubbleRole = (typeof engineBubbleRoles)[number];

export type EngineResultAssetKind = "character" | "partner" | "background" | "part-sheet" | "tab-icon" | "integrated" | "kit";

/** 매니페스트가 이름 붙이는 파일 하나. 같은 경로의 바이트는 바뀌지 않는다(엔진의 추가 전용 저장). */
export type EngineResultAsset = {
  path: string;
  kind: EngineResultAssetKind;
  assetId?: string;
  mediaType: "image/png" | "application/json";
  bytes: number;
  sha256: string;
  signedUrl?: string;
  signedUrlExpiresAt?: string;
  width?: number;
  height?: number;
};

type SlotBase = {
  slotId: string;
  role: string;
  section: string;
  group: string;
  platform: ThemePlatform;
  label: string;
};

/** 파일이 있는 이미지 슬롯. `assetPath`는 `assets`의 항목이고 `fileName`은 슬롯의 정확한 업로드 파일명이다. */
export type EngineImageSlot = SlotBase & {
  status: "generated" | "kit" | "code-background";
  kind: "image" | "ninepatch";
  fileName: string;
  assetPath: string;
  size: { width: number; height: number };
};
/** `hex`는 `#rrggbb`, `alpha`는 불투명이 아닐 때만 있는 0..1 값이다. */
export type EngineColorSlot = SlotBase & { status: "color"; kind: "color"; key: string; hex: string; alpha?: number };
/** 엔진이 건드리지 않아 앱 기본값을 그대로 쓰는 슬롯. */
export type EngineDefaultSlot = SlotBase & { status: "app-default"; kind: ThemeSlotKind };
/** 말풍선 4종 중 하나. 완성 파일이 아니라 `bubbles`의 재료로 앱이 합성한다. */
export type EngineBubbleSlot = SlotBase & { status: "bubble-material"; kind: "image" | "ninepatch"; fileName: string; bubbleRole: EngineBubbleRole };
/** 엔진이 만들지 못한 슬롯(원본 파일이 없거나 읽을 수 없음). */
export type EngineMissingSlot = SlotBase & { status: "missing"; kind: ThemeSlotKind; reason: string };
export type EngineResultSlot = EngineImageSlot | EngineColorSlot | EngineDefaultSlot | EngineBubbleSlot | EngineMissingSlot;

export type EngineGenerationMode = "separated" | "integrated";

/** 원본이 필요한 기획 값만. 영어 생성 프롬프트와 운영자 메모는 엔진 밖으로 나오지 않는다. */
export type EngineResultPlan = {
  mode?: "light" | "dark";
  backgroundDefault?: string;
  titleKo?: string;
  summaryKo?: string;
  /** 0 내 말풍선 채움, 1 상대 채움, 2 외곽선, 3 강조. `#rrggbb`이거나 색 이름일 수 있다. */
  palette: string[];
  bodyColor?: string;
  bubbleBorder?: "tonal" | "none" | "palette";
  backgroundDecoration?: "auto" | "none";
  generationMode: EngineGenerationMode;
  bodyRole?: "independent" | "character-body" | "object" | "stretchy-material";
  keepPhoto?: boolean;
  characterNameKo?: string;
  partnerNameKo?: string;
};

export type EngineBubbleAxes = {
  body: "independent" | "character-body" | "object";
  contact: "apart" | "touching" | "overlap-front" | "peek-behind" | "fused";
  position: "top-right" | "top-left" | "bottom-right" | "bottom-left" | "side" | "top-center" | "two-edges";
};

/** 엔진의 말풍선 미세 조정 값. 이미지(`decorationImage`, `accentImage`)는 계약에서 빠져 있고 여기서도 받지 않는다. */
export type EngineBubbleAdjust = {
  bodyWidth?: number;
  bodyHeight?: number;
  preset?: "square" | "rounded" | "capsule" | "circle";
  fill?: string;
  borderColor?: string;
  borderWidth?: number;
  radius?: number;
  bodyScale?: number;
  canvasWidth?: number;
  canvasHeight?: number;
  decoration?: { offsetX: number; offsetY: number; scale: number; flipX?: boolean };
  placement?: "front" | "behind";
  accent?: { offsetX: number; offsetY: number; scale: number; flipX: boolean };
};

export const engineComposeArchetypes = ["corner-companion", "edge-lean", "body-bubble", "below-speaker"] as const;
export const engineComposePoseKinds = ["sitting", "lying-on-edge", "standing", "hanging", "peeking", "other"] as const;
export const engineComposePoseContacts = ["on-edge", "beside"] as const;
export const engineComposeFacings = ["left", "right", "front"] as const;

/**
 * 말풍선 합성이 읽는 선택 입력(`bubbles.compose`, 결정 0021). **필드마다 따로, 관대하게** 읽는다: 모르는 값이면 그 필드만 비우고
 * 합성의 기본값으로 물러난다. 한 필드가 틀려도 매니페스트나 `compose` 전체를 거절하지 않는다. 읽을 수 있는 필드가 없으면 `compose`가 없다.
 * 값은 모두 열거형이나 참/거짓이라 길이 상한이 따로 필요 없다.
 */
export type EngineBubbleCompose = {
  archetype?: (typeof engineComposeArchetypes)[number];
  generated?: boolean;
  bodyShape?: "square";
  poseKind?: (typeof engineComposePoseKinds)[number];
  poseContact?: (typeof engineComposePoseContacts)[number];
  characterFacing?: (typeof engineComposeFacings)[number];
  partnerFacing?: (typeof engineComposeFacings)[number];
};

export type EngineIntegratedBubble = { role: EngineBubbleRole; path: string; geometryPath: string };

/** 말풍선 4종의 합성 전 재료. 합성은 원본 브라우저가 한다(3단계). */
export type EngineBubbleMaterials = {
  mode: EngineGenerationMode;
  axes: EngineBubbleAxes;
  continuation: "body-only" | "small-prop";
  partner: "other-pose" | "body-only" | "other-character";
  /** 투명 배경 주인공(내 쪽). `separated`에서는 필수다. */
  characterPath?: string;
  partnerPath?: string;
  adjust?: EngineBubbleAdjust;
  /** 합성 입력(분리형에서만). 없으면 합성이 기본값으로 물러난다. */
  compose?: EngineBubbleCompose;
  /** `integrated`에서 필수. 엔진이 한 장으로 그린 그림과 그 말풍선 4장·기하 파일. */
  integrated?: { assetPath: string; bubbles: EngineIntegratedBubble[] };
};

export type EngineResultManifest = {
  version: typeof ENGINE_RESULT_VERSION;
  jobId: string;
  revision: number;
  createdAt: string;
  plan: EngineResultPlan;
  slots: Record<ThemePlatform, EngineResultSlot[]>;
  bubbles: EngineBubbleMaterials;
  assets: EngineResultAsset[];
  backgroundCandidates?: EngineBackgroundCandidate[];
  /** 색 재료와 예외(schema 1). 없으면 슬롯에 적힌 색을 예전 규칙으로 읽는다. */
  colorIntent?: EngineColorIntent;
  /** `colorIntent`를 읽다가 버린 항목과 이유. 있을 때만 담는다. */
  colorIntentNotes?: string[];
};

export type EngineBackgroundCandidate = {
  id: string;
  source: "code" | "ai";
  status: "ready" | "failed";
  assetPath?: string;
  legible?: boolean;
  mode?: "light" | "dark";
  note?: string;
};

/** 원본 매니페스트(`lib/theme/manifest/*.slots.json`)에서 온 슬롯 목록. 검증이 이 목록과 대조한다. */
export type ExpectedEngineSlot = { slotId: string; role: string; kind: ThemeSlotKind; section?: string; group?: string; label?: string };
export type ExpectedEngineSlots = Readonly<Record<ThemePlatform, readonly ExpectedEngineSlot[]>>;

export type EngineManifestParseResult =
  | { ok: true; manifest: EngineResultManifest }
  | { ok: false; issues: string[] };

const platforms: readonly ThemePlatform[] = ["ios", "android"];
const maxIssues = 30;

/** 입력 크기 상한. 큰 매니페스트를 끝까지 순회하거나 큰 결과 객체를 만들지 않도록, 넘는 배열은 순회 전에 거절한다. */
export const engineManifestLimits = {
  slotsPerPlatform: 256,
  assets: 512,
  palette: 12,
  integratedBubbles: 4,
  id: 120,
  section: 60,
  label: 200,
  assetId: 200,
  slotKey: 300,
  reason: 500,
  text: 500,
  jobId: 30,
  timestamp: 40,
  sha256: 64,
  hex: 7,
} as const;

/** 앱이 실제로 쓰는 슬롯 목록. 엔진 매니페스트는 이 목록의 id·역할·종류와 정확히 맞아야 한다. */
export function themeExpectedEngineSlots(): ExpectedEngineSlots {
  const of = (platform: ThemePlatform) => getThemeSlots(platform).map((slot) => ({ slotId: slot.id, role: slot.role, kind: slot.kind, section: slot.section, group: slot.group, label: slot.label }));
  return { ios: of("ios"), android: of("android") };
}

/**
 * 네트워크로 받은 JSON(`unknown`)을 매니페스트로 검증한다. 모르는 키는 버리고 계약에 있는 필드만 복사해 돌려준다.
 *
 * 두 단계다. 1) 필드 모양, 2) 매니페스트 안의 참조와 슬롯 목록 대조. 모양이 틀리면 2단계는 건너뛴다.
 * 검증은 파일 바이트를 보지 못한다. 크기·sha-256 대조는 바이트를 내려받는 쪽의 몫이다.
 */
export function parseEngineResultManifest(input: unknown, expected: ExpectedEngineSlots = themeExpectedEngineSlots()): EngineManifestParseResult {
  const issues = new IssueList();
  const manifest = readManifest(input, issues);
  if (!manifest || issues.count) return { ok: false, issues: issues.list };
  fillMissingColorSlots(manifest, expected);
  attachColorIntent(manifest, input as Raw, expected);
  checkReferences(manifest, issues);
  checkSlotList(manifest, expected, issues);
  if (issues.count) return { ok: false, issues: issues.list };
  return { ok: true, manifest };
}

/** 이 플랫폼의 슬롯 파일 경로(중복 없음). 바이트를 내려받을 때 쓴다. */
export function listSlotAssetPaths(manifest: EngineResultManifest, platform: ThemePlatform): string[] {
  const paths = new Set<string>();
  for (const slot of manifest.slots[platform]) if ("assetPath" in slot) paths.add(slot.assetPath);
  return [...paths];
}

/** 말풍선 합성(3단계)에 필요한 경로. 어댑터는 이 파일을 읽지 않는다. */
export function listBubbleMaterialPaths(manifest: EngineResultManifest): string[] {
  const { bubbles } = manifest;
  const paths = [bubbles.characterPath, bubbles.partnerPath, bubbles.integrated?.assetPath];
  for (const bubble of bubbles.integrated?.bubbles ?? []) paths.push(bubble.path, bubble.geometryPath);
  return [...new Set(paths.filter((path): path is string => path !== undefined))];
}

// ---------------------------------------------------------------------------------------------
// 읽기: unknown → 타입

class IssueList {
  readonly list: string[] = [];
  count = 0;
  add(path: string, message: string) {
    this.count += 1;
    if (this.list.length < maxIssues) this.list.push(`${path}: ${message}`);
    else if (this.list.length === maxIssues) this.list.push("…(이후 문제는 생략)");
  }
}

type Raw = Record<string, unknown>;

const isRecord = (value: unknown): value is Raw => typeof value === "object" && value !== null && !Array.isArray(value);

function readObject(value: unknown, path: string, issues: IssueList): Raw | undefined {
  if (isRecord(value)) return value;
  issues.add(path, "객체여야 합니다");
  return undefined;
}

/** 길이 상한은 항상 있다. 값이 길면 진단에 값을 싣지 않고 경로와 상한만 적는다. */
function readString(value: unknown, path: string, issues: IssueList, options: { nonEmpty?: boolean; max?: number } = {}): string | undefined {
  if (typeof value !== "string") { issues.add(path, "문자열이어야 합니다"); return undefined; }
  const max = options.max ?? engineManifestLimits.text;
  if (value.length > max) { issues.add(path, `${max}자를 넘을 수 없습니다`); return undefined; }
  if (options.nonEmpty && value.length === 0) { issues.add(path, "비어 있을 수 없습니다"); return undefined; }
  return value;
}

function readOptionalString(raw: Raw, key: string, path: string, issues: IssueList): string | undefined {
  return raw[key] === undefined ? undefined : readString(raw[key], `${path}.${key}`, issues);
}

function readInt(value: unknown, path: string, issues: IssueList, min: number): number | undefined {
  if (typeof value === "number" && Number.isInteger(value) && value >= min) return value;
  issues.add(path, `${min} 이상의 정수여야 합니다`);
  return undefined;
}

function readNumber(value: unknown, path: string, issues: IssueList): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  issues.add(path, "유한한 숫자여야 합니다");
  return undefined;
}

function readBoolean(value: unknown, path: string, issues: IssueList): boolean | undefined {
  if (typeof value === "boolean") return value;
  issues.add(path, "true/false여야 합니다");
  return undefined;
}

function readEnum<T extends string>(value: unknown, options: readonly T[], path: string, issues: IssueList): T | undefined {
  if (typeof value === "string" && (options as readonly string[]).includes(value)) return value as T;
  issues.add(path, `${options.join(" | ")} 중 하나여야 합니다`);
  return undefined;
}

function readOptionalEnum<T extends string>(raw: Raw, key: string, options: readonly T[], path: string, issues: IssueList): T | undefined {
  return raw[key] === undefined ? undefined : readEnum(raw[key], options, `${path}.${key}`, issues);
}

/** 작업 폴더 기준 상대 경로. 슬래시 구분, 빈 조각·`.`·`..`·역슬래시·드라이브 문자·NUL 불가. */
function readJobPath(value: unknown, path: string, issues: IssueList): string | undefined {
  if (typeof value !== "string" || value.length === 0 || value.length > 300) { issues.add(path, "작업 폴더 기준 상대 경로여야 합니다"); return undefined; }
  const safe = !value.startsWith("/") && !/[\\:\0]/.test(value) && value.split("/").every((segment) => segment !== "" && segment !== "." && segment !== "..");
  if (!safe) { issues.add(path, `안전하지 않은 경로입니다: ${value}`); return undefined; }
  return value;
}

function readOptionalJobPath(raw: Raw, key: string, path: string, issues: IssueList): string | undefined {
  return raw[key] === undefined ? undefined : readJobPath(raw[key], `${path}.${key}`, issues);
}

/** 길이가 상한을 넘으면 원소를 읽지 않고 거절한다. */
function readArray(value: unknown, path: string, issues: IssueList, max: number): unknown[] | undefined {
  if (!Array.isArray(value)) { issues.add(path, "배열이어야 합니다"); return undefined; }
  if (value.length > max) { issues.add(path, `원소는 ${max}개를 넘을 수 없습니다(받은 개수: ${value.length})`); return undefined; }
  return value;
}

const assetKinds = ["character", "partner", "background", "part-sheet", "tab-icon", "integrated", "kit"] as const;
const slotKinds = ["image", "ninepatch", "color"] as const;
const fileKinds = ["image", "ninepatch"] as const;
const generationModes = ["separated", "integrated"] as const;
const bodyRoles = ["independent", "character-body", "object", "stretchy-material"] as const;

function readManifest(input: unknown, issues: IssueList): EngineResultManifest | undefined {
  const raw = readObject(input, "manifest", issues);
  if (!raw) return undefined;
  if (raw.version !== ENGINE_RESULT_VERSION) issues.add("version", `${ENGINE_RESULT_VERSION}만 지원합니다${typeof raw.version === "number" ? `(받은 값: ${raw.version})` : ""}`);
  const jobId = readString(raw.jobId, "jobId", issues, { max: engineManifestLimits.jobId });
  if (jobId !== undefined && !/^[0-9]{8}T[0-9]{6}Z-[a-z0-9]{6}$/.test(jobId)) issues.add("jobId", "YYYYMMDDTHHMMSSZ-xxxxxx 형식이어야 합니다");
  const revision = readInt(raw.revision, "revision", issues, 1);
  const createdAt = readString(raw.createdAt, "createdAt", issues, { max: engineManifestLimits.timestamp });
  if (createdAt !== undefined && !(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/.test(createdAt) && !Number.isNaN(Date.parse(createdAt)))) issues.add("createdAt", "UTC ISO 시각이어야 합니다");

  const plan = readPlan(raw.plan, issues);
  const slotsRaw = readObject(raw.slots, "slots", issues);
  const slots = slotsRaw ? { ios: readSlots(slotsRaw.ios, "ios", issues), android: readSlots(slotsRaw.android, "android", issues) } : undefined;
  const bubbles = readBubbles(raw.bubbles, issues);
  const assetsRaw = readArray(raw.assets, "assets", issues, engineManifestLimits.assets);
  const assets = assetsRaw?.map((asset, index) => readAsset(asset, `assets[${index}]`, issues));
  const backgroundCandidates = raw.backgroundCandidates === undefined ? undefined : readArray(raw.backgroundCandidates, "backgroundCandidates", issues, 16)?.map((value, index) => {
    const path = `backgroundCandidates[${index}]`;
    const candidate = readObject(value, path, issues);
    if (!candidate) return undefined;
    const id = readString(candidate.id, `${path}.id`, issues, { nonEmpty: true, max: engineManifestLimits.assetId });
    const source = readEnum(candidate.source, ["code", "ai"] as const, `${path}.source`, issues);
    const status = readEnum(candidate.status, ["ready", "failed"] as const, `${path}.status`, issues);
    const assetPath = readOptionalJobPath(candidate, "assetPath", path, issues);
    const legible = candidate.legible === undefined ? undefined : readBoolean(candidate.legible, `${path}.legible`, issues);
    const mode = readOptionalEnum(candidate, "mode", ["light", "dark"] as const, path, issues);
    const note = readOptionalString(candidate, "note", path, issues);
    if (status === "ready" && !assetPath) issues.add(`${path}.assetPath`, "준비된 후보에는 파일이 필요합니다");
    if (!id || !source || !status) return undefined;
    return { id, source, status, ...(assetPath !== undefined ? { assetPath } : {}), ...(legible !== undefined ? { legible } : {}), ...(mode !== undefined ? { mode } : {}), ...(note !== undefined ? { note } : {}) };
  });

  if (issues.count || !plan || !slots?.ios || !slots.android || !bubbles || !assets || jobId === undefined || revision === undefined || createdAt === undefined) return undefined;
  return {
    version: ENGINE_RESULT_VERSION,
    jobId,
    revision,
    createdAt,
    plan,
    slots: { ios: slots.ios as EngineResultSlot[], android: slots.android as EngineResultSlot[] },
    bubbles,
    assets: assets as EngineResultAsset[],
    ...(backgroundCandidates !== undefined ? { backgroundCandidates: backgroundCandidates as EngineBackgroundCandidate[] } : {}),
  };
}

function readAsset(value: unknown, path: string, issues: IssueList): EngineResultAsset | undefined {
  const raw = readObject(value, path, issues);
  if (!raw) return undefined;
  const assetPath = readJobPath(raw.path, `${path}.path`, issues);
  const kind = readEnum(raw.kind, assetKinds, `${path}.kind`, issues);
  const assetId = raw.assetId === undefined ? undefined : readString(raw.assetId, `${path}.assetId`, issues, { nonEmpty: true, max: engineManifestLimits.assetId });
  const mediaType = readEnum(raw.mediaType, ["image/png", "application/json"] as const, `${path}.mediaType`, issues);
  const bytes = readInt(raw.bytes, `${path}.bytes`, issues, 0);
  const sha256 = readString(raw.sha256, `${path}.sha256`, issues, { max: engineManifestLimits.sha256 });
  if (sha256 !== undefined && !/^[0-9a-f]{64}$/.test(sha256)) issues.add(`${path}.sha256`, "소문자 16진수 sha-256이어야 합니다");
  const width = raw.width === undefined ? undefined : readInt(raw.width, `${path}.width`, issues, 1);
  const height = raw.height === undefined ? undefined : readInt(raw.height, `${path}.height`, issues, 1);
  if (mediaType === "image/png" && (raw.width === undefined || raw.height === undefined)) issues.add(path, "png 에셋은 width와 height가 필요합니다");
  if (assetPath === undefined || kind === undefined || mediaType === undefined || bytes === undefined || sha256 === undefined) return undefined;
  return {
    path: assetPath, kind, mediaType, bytes, sha256,
    ...(typeof raw.signedUrl === "string" && raw.signedUrl.length <= 16384 ? { signedUrl: raw.signedUrl } : {}),
    ...(typeof raw.signedUrlExpiresAt === "string" && raw.signedUrlExpiresAt.length <= 64 ? { signedUrlExpiresAt: raw.signedUrlExpiresAt } : {}),
    ...(assetId !== undefined ? { assetId } : {}),
    ...(width !== undefined ? { width } : {}),
    ...(height !== undefined ? { height } : {}),
  };
}

function readPlan(value: unknown, issues: IssueList): EngineResultPlan | undefined {
  const raw = readObject(value, "plan", issues);
  if (!raw) return undefined;
  const palette: string[] = [];
  const paletteRaw = readArray(raw.palette, "plan.palette", issues, engineManifestLimits.palette);
  if (paletteRaw) {
    paletteRaw.forEach((entry, index) => { const color = readString(entry, `plan.palette[${index}]`, issues, { max: 100 }); if (color !== undefined) palette.push(color); });
  }
  const generationMode = readEnum(raw.generationMode, generationModes, "plan.generationMode", issues);
  const bodyColor = readOptionalString(raw, "bodyColor", "plan", issues);
  if (bodyColor !== undefined && !/^#[0-9a-fA-F]{6}$/.test(bodyColor)) issues.add("plan.bodyColor", "#rrggbb여야 합니다");
  const keepPhoto = raw.keepPhoto === undefined ? undefined : readBoolean(raw.keepPhoto, "plan.keepPhoto", issues);
  if (generationMode === undefined) return undefined;
  const titleKo = readOptionalString(raw, "titleKo", "plan", issues);
  const summaryKo = readOptionalString(raw, "summaryKo", "plan", issues);
  const characterNameKo = readOptionalString(raw, "characterNameKo", "plan", issues);
  const partnerNameKo = readOptionalString(raw, "partnerNameKo", "plan", issues);
  const bubbleBorder = readOptionalEnum(raw, "bubbleBorder", ["tonal", "none", "palette"] as const, "plan", issues);
  const backgroundDecoration = readOptionalEnum(raw, "backgroundDecoration", ["auto", "none"] as const, "plan", issues);
  const bodyRole = readOptionalEnum(raw, "bodyRole", bodyRoles, "plan", issues);
  const backgroundDefault = readOptionalString(raw, "backgroundDefault", "plan", issues);
  return {
    palette, generationMode,
    ...(backgroundDefault !== undefined ? { backgroundDefault } : {}),
    ...(raw.mode === "light" || raw.mode === "dark" ? { mode: raw.mode } : {}),
    ...(titleKo !== undefined ? { titleKo } : {}),
    ...(summaryKo !== undefined ? { summaryKo } : {}),
    ...(bodyColor !== undefined ? { bodyColor } : {}),
    ...(bubbleBorder !== undefined ? { bubbleBorder } : {}),
    ...(backgroundDecoration !== undefined ? { backgroundDecoration } : {}),
    ...(bodyRole !== undefined ? { bodyRole } : {}),
    ...(keepPhoto !== undefined ? { keepPhoto } : {}),
    ...(characterNameKo !== undefined ? { characterNameKo } : {}),
    ...(partnerNameKo !== undefined ? { partnerNameKo } : {}),
  };
}

function readSlots(value: unknown, platform: ThemePlatform, issues: IssueList): (EngineResultSlot | undefined)[] | undefined {
  const raws = readArray(value, `slots.${platform}`, issues, engineManifestLimits.slotsPerPlatform);
  return raws?.map((raw, index) => readSlot(raw, platform, `slots.${platform}[${index}]`, issues));
}

function readSlot(value: unknown, platform: ThemePlatform, path: string, issues: IssueList): EngineResultSlot | undefined {
  const raw = readObject(value, path, issues);
  if (!raw) return undefined;
  const slotId = readString(raw.slotId, `${path}.slotId`, issues, { nonEmpty: true, max: engineManifestLimits.id });
  const role = readString(raw.role, `${path}.role`, issues, { nonEmpty: true, max: engineManifestLimits.id });
  const section = readString(raw.section, `${path}.section`, issues, { max: engineManifestLimits.section });
  const group = readString(raw.group, `${path}.group`, issues, { max: engineManifestLimits.section });
  const label = readString(raw.label, `${path}.label`, issues, { max: engineManifestLimits.label });
  const slotPlatform = readEnum(raw.platform, platforms, `${path}.platform`, issues);
  if (slotPlatform !== undefined && slotPlatform !== platform) issues.add(`${path}.platform`, `${platform} 목록에 다른 플랫폼(${slotPlatform}) 슬롯이 있습니다`);
  const status = readEnum(raw.status, ["generated", "kit", "code-background", "color", "app-default", "bubble-material", "missing"] as const, `${path}.status`, issues);
  if (slotId === undefined || role === undefined || section === undefined || group === undefined || label === undefined || slotPlatform === undefined || status === undefined) return undefined;
  const base: SlotBase = { slotId, role, section, group, platform: slotPlatform, label };

  switch (status) {
    case "generated": case "kit": case "code-background": {
      const kind = readEnum(raw.kind, fileKinds, `${path}.kind`, issues);
      const fileName = readFileName(raw.fileName, `${path}.fileName`, issues);
      const assetPath = readJobPath(raw.assetPath, `${path}.assetPath`, issues);
      const sizeRaw = readObject(raw.size, `${path}.size`, issues);
      const width = sizeRaw ? readInt(sizeRaw.width, `${path}.size.width`, issues, 1) : undefined;
      const height = sizeRaw ? readInt(sizeRaw.height, `${path}.size.height`, issues, 1) : undefined;
      if (kind === undefined || fileName === undefined || assetPath === undefined || width === undefined || height === undefined) return undefined;
      return { ...base, status, kind, fileName, assetPath, size: { width, height } };
    }
    case "color": {
      if (raw.kind !== "color") issues.add(`${path}.kind`, "color여야 합니다");
      const key = readString(raw.key, `${path}.key`, issues, { max: engineManifestLimits.slotKey });
      const hex = readString(raw.hex, `${path}.hex`, issues, { max: engineManifestLimits.hex });
      if (hex !== undefined && !/^#[0-9a-f]{6}$/.test(hex)) issues.add(`${path}.hex`, "소문자 #rrggbb여야 합니다");
      const alpha = raw.alpha === undefined ? undefined : readNumber(raw.alpha, `${path}.alpha`, issues);
      if (alpha !== undefined && (alpha < 0 || alpha > 1)) issues.add(`${path}.alpha`, "0..1이어야 합니다");
      if (raw.kind !== "color" || key === undefined || hex === undefined || !/^#[0-9a-f]{6}$/.test(hex) || (alpha !== undefined && (alpha < 0 || alpha > 1))) return undefined;
      return { ...base, status, kind: "color", key, hex, ...(alpha !== undefined ? { alpha } : {}) };
    }
    case "app-default": {
      const kind = readEnum(raw.kind, slotKinds, `${path}.kind`, issues);
      return kind === undefined ? undefined : { ...base, status, kind };
    }
    case "bubble-material": {
      const kind = readEnum(raw.kind, fileKinds, `${path}.kind`, issues);
      const fileName = readFileName(raw.fileName, `${path}.fileName`, issues);
      const bubbleRole = readEnum(raw.bubbleRole, engineBubbleRoles, `${path}.bubbleRole`, issues);
      return kind === undefined || fileName === undefined || bubbleRole === undefined ? undefined : { ...base, status, kind, fileName, bubbleRole };
    }
    case "missing": {
      const kind = readEnum(raw.kind, slotKinds, `${path}.kind`, issues);
      const reason = readString(raw.reason, `${path}.reason`, issues, { max: engineManifestLimits.reason });
      return kind === undefined || reason === undefined ? undefined : { ...base, status, kind, reason };
    }
  }
}

/** 업로드 파일명. 경로 조각이 섞이면 `File` 이름과 내보내기 경로가 어긋나므로 이름 하나만 받는다. */
function readFileName(value: unknown, path: string, issues: IssueList): string | undefined {
  const name = readString(value, path, issues, { nonEmpty: true, max: 200 });
  if (name === undefined) return undefined;
  if (/[\\/:\0]/.test(name) || name === "." || name === "..") { issues.add(path, `파일 이름이어야 합니다: ${name}`); return undefined; }
  return name;
}

function readBubbles(value: unknown, issues: IssueList): EngineBubbleMaterials | undefined {
  const raw = readObject(value, "bubbles", issues);
  if (!raw) return undefined;
  const mode = readEnum(raw.mode, generationModes, "bubbles.mode", issues);
  const axesRaw = readObject(raw.axes, "bubbles.axes", issues);
  const axes = axesRaw ? {
    body: readEnum(axesRaw.body, ["independent", "character-body", "object"] as const, "bubbles.axes.body", issues),
    contact: readEnum(axesRaw.contact, ["apart", "touching", "overlap-front", "peek-behind", "fused"] as const, "bubbles.axes.contact", issues),
    position: readEnum(axesRaw.position, ["top-right", "top-left", "bottom-right", "bottom-left", "side", "top-center", "two-edges"] as const, "bubbles.axes.position", issues),
  } : undefined;
  const continuation = readEnum(raw.continuation, ["body-only", "small-prop"] as const, "bubbles.continuation", issues);
  const partner = readEnum(raw.partner, ["other-pose", "body-only", "other-character"] as const, "bubbles.partner", issues);
  const characterPath = readOptionalJobPath(raw, "characterPath", "bubbles", issues);
  const partnerPath = readOptionalJobPath(raw, "partnerPath", "bubbles", issues);
  const adjust = raw.adjust === undefined ? undefined : readAdjust(raw.adjust, issues);
  const integrated = raw.integrated === undefined ? undefined : readIntegrated(raw.integrated, issues);
  const compose = mode === "separated" ? readCompose(raw.compose, partnerPath !== undefined) : undefined;

  if (mode === "separated" && characterPath === undefined) issues.add("bubbles.characterPath", "separated 모드는 캐릭터 이미지가 필요합니다");
  if (mode === "integrated" && integrated === undefined) issues.add("bubbles.integrated", "integrated 모드는 엔진이 만든 일체형 그림이 필요합니다");
  if (mode === undefined || !axes?.body || !axes.contact || !axes.position || continuation === undefined || partner === undefined) return undefined;
  return {
    mode,
    axes: { body: axes.body, contact: axes.contact, position: axes.position },
    continuation, partner,
    ...(characterPath !== undefined ? { characterPath } : {}),
    ...(partnerPath !== undefined ? { partnerPath } : {}),
    ...(adjust ? { adjust } : {}),
    ...(compose ? { compose } : {}),
    ...(integrated ? { integrated } : {}),
  };
}

/**
 * `bubbles.compose`를 필드별로 관대하게 읽는다(결정 0021의 읽기 규칙). 이슈를 쌓지 않는다: 틀린 필드는 조용히 버려서
 * 합성이 기본값으로 물러나게 한다. 일체형에는 합성 입력이 없으므로 호출하지 않는다. 전제가 없는 필드도 버린다:
 * `partnerFacing`은 `partnerPath`가, `poseContact`는 `poseKind`가 있어야 한다.
 */
function readCompose(value: unknown, hasPartner: boolean): EngineBubbleCompose | undefined {
  if (!isRecord(value)) return undefined;
  const pick = <T extends string>(candidate: unknown, options: readonly T[]): T | undefined =>
    typeof candidate === "string" && (options as readonly string[]).includes(candidate) ? (candidate as T) : undefined;
  const archetype = pick(value.archetype, engineComposeArchetypes);
  const generated = typeof value.generated === "boolean" ? value.generated : undefined;
  const bodyShape = pick(value.bodyShape, ["square"] as const);
  const poseKind = pick(value.poseKind, engineComposePoseKinds);
  const poseContact = poseKind !== undefined ? pick(value.poseContact, engineComposePoseContacts) : undefined;
  const characterFacing = pick(value.characterFacing, engineComposeFacings);
  const partnerFacing = hasPartner ? pick(value.partnerFacing, engineComposeFacings) : undefined;
  const compose: EngineBubbleCompose = {
    ...(archetype !== undefined ? { archetype } : {}),
    ...(generated !== undefined ? { generated } : {}),
    ...(bodyShape !== undefined ? { bodyShape } : {}),
    ...(poseKind !== undefined ? { poseKind } : {}),
    ...(poseContact !== undefined ? { poseContact } : {}),
    ...(characterFacing !== undefined ? { characterFacing } : {}),
    ...(partnerFacing !== undefined ? { partnerFacing } : {}),
  };
  return Object.keys(compose).length > 0 ? compose : undefined;
}

function readIntegrated(value: unknown, issues: IssueList): EngineBubbleMaterials["integrated"] {
  const raw = readObject(value, "bubbles.integrated", issues);
  if (!raw) return undefined;
  const assetPath = readJobPath(raw.assetPath, "bubbles.integrated.assetPath", issues);
  const list = readArray(raw.bubbles, "bubbles.integrated.bubbles", issues, engineManifestLimits.integratedBubbles);
  if (list && list.length !== 4) issues.add("bubbles.integrated.bubbles", "정확히 4개여야 합니다");
  const bubbles: EngineIntegratedBubble[] = [];
  list?.forEach((entry, index) => {
    const path = `bubbles.integrated.bubbles[${index}]`;
    const bubble = readObject(entry, path, issues);
    if (!bubble) return;
    const role = readEnum(bubble.role, engineBubbleRoles, `${path}.role`, issues);
    const bubblePath = readJobPath(bubble.path, `${path}.path`, issues);
    const geometryPath = readJobPath(bubble.geometryPath, `${path}.geometryPath`, issues);
    if (role !== undefined && bubblePath !== undefined && geometryPath !== undefined) bubbles.push({ role, path: bubblePath, geometryPath });
  });
  if (new Set(bubbles.map((bubble) => bubble.role)).size !== bubbles.length) issues.add("bubbles.integrated.bubbles", "역할이 서로 달라야 합니다");
  if (assetPath === undefined || bubbles.length !== 4) return undefined;
  return { assetPath, bubbles };
}

function readAdjust(value: unknown, issues: IssueList): EngineBubbleAdjust | undefined {
  const raw = readObject(value, "bubbles.adjust", issues);
  if (!raw) return undefined;
  const out: EngineBubbleAdjust = {};
  const numberKeys = ["bodyWidth", "bodyHeight", "borderWidth", "radius", "bodyScale", "canvasWidth", "canvasHeight"] as const;
  for (const key of numberKeys) if (raw[key] !== undefined) { const n = readNumber(raw[key], `bubbles.adjust.${key}`, issues); if (n !== undefined) out[key] = n; }
  for (const key of ["fill", "borderColor"] as const) if (raw[key] !== undefined) { const s = readString(raw[key], `bubbles.adjust.${key}`, issues); if (s !== undefined) out[key] = s; }
  const preset = readOptionalEnum(raw, "preset", ["square", "rounded", "capsule", "circle"] as const, "bubbles.adjust", issues);
  if (preset !== undefined) out.preset = preset;
  const placement = readOptionalEnum(raw, "placement", ["front", "behind"] as const, "bubbles.adjust", issues);
  if (placement !== undefined) out.placement = placement;
  if (raw.decoration !== undefined) {
    const placed = readPlacement(raw.decoration, "bubbles.adjust.decoration", issues, false);
    if (placed) out.decoration = placed;
  }
  if (raw.accent !== undefined) {
    const placed = readPlacement(raw.accent, "bubbles.adjust.accent", issues, true);
    if (placed && placed.flipX !== undefined) out.accent = { ...placed, flipX: placed.flipX };
  }
  return out;
}

function readPlacement(value: unknown, path: string, issues: IssueList, flipRequired: boolean): { offsetX: number; offsetY: number; scale: number; flipX?: boolean } | undefined {
  const raw = readObject(value, path, issues);
  if (!raw) return undefined;
  const offsetX = readNumber(raw.offsetX, `${path}.offsetX`, issues);
  const offsetY = readNumber(raw.offsetY, `${path}.offsetY`, issues);
  const scale = readNumber(raw.scale, `${path}.scale`, issues);
  const flipX = raw.flipX === undefined ? undefined : readBoolean(raw.flipX, `${path}.flipX`, issues);
  if (flipRequired && raw.flipX === undefined) issues.add(`${path}.flipX`, "true/false여야 합니다");
  if (offsetX === undefined || offsetY === undefined || scale === undefined) return undefined;
  return { offsetX, offsetY, scale, ...(flipX !== undefined ? { flipX } : {}) };
}

// ---------------------------------------------------------------------------------------------
// 2단계: 매니페스트 안의 참조, 슬롯 목록

const bubbleSlotRole = /^bubble_(me|you)_[12]$/;

/** 목록 없이도 되는 검사: 참조가 매니페스트 안에 있고, 플랫폼마다 말풍선 4종이 합성 전 재료로 정확히 한 번씩 있다. */
function checkReferences(manifest: EngineResultManifest, issues: IssueList) {
  const assetsByPath = new Map<string, EngineResultAsset>();
  manifest.assets.forEach((asset, index) => {
    if (assetsByPath.has(asset.path)) issues.add(`assets[${index}].path`, `중복된 에셋 경로: ${asset.path}`);
    assetsByPath.set(asset.path, asset);
  });
  const need = (path: string, target: string | undefined) => {
    if (target !== undefined && !assetsByPath.has(target)) issues.add(path, `assets에 없는 경로: ${target}`);
  };

  manifest.backgroundCandidates?.forEach((candidate, index) => {
    need(`backgroundCandidates[${index}].assetPath`, candidate.assetPath);
    const asset = candidate.assetPath && assetsByPath.get(candidate.assetPath);
    if (asset && (asset.kind !== "background" || asset.mediaType !== "image/png")) issues.add(`backgroundCandidates[${index}].assetPath`, "배경 PNG여야 합니다");
  });

  for (const platform of platforms) {
    const ids = new Set<string>();
    manifest.slots[platform].forEach((slot, index) => {
      const path = `slots.${platform}[${index}]`;
      if (ids.has(slot.slotId)) issues.add(`${path}.slotId`, `중복된 슬롯 id: ${slot.slotId}`);
      ids.add(slot.slotId);
      if ("assetPath" in slot) {
        need(`${path}.assetPath`, slot.assetPath);
        const asset = assetsByPath.get(slot.assetPath);
        if (asset && asset.mediaType !== "image/png") issues.add(`${path}.assetPath`, `이미지 슬롯의 파일은 png여야 합니다: ${slot.assetPath}`);
      }
      const isBubbleRole = bubbleSlotRole.test(slot.role);
      if (isBubbleRole && slot.status !== "bubble-material") issues.add(`${path}.status`, `말풍선 슬롯 ${slot.slotId}은 bubble-material이어야 합니다`);
      if (slot.status === "bubble-material" && (!isBubbleRole || slot.bubbleRole !== slot.role)) issues.add(`${path}.bubbleRole`, `bubble-material 슬롯 ${slot.slotId}의 역할이 맞지 않습니다`);
    });
    const roles = manifest.slots[platform].filter((slot) => slot.status === "bubble-material").map((slot) => slot.role).sort();
    if (roles.join() !== [...engineBubbleRoles].sort().join()) issues.add(`slots.${platform}`, `${platform}에는 말풍선 4종(${engineBubbleRoles.join(", ")})이 합성 전 재료로 정확히 한 번씩 있어야 합니다`);
  }

  const bubbles = manifest.bubbles;
  need("bubbles.characterPath", bubbles.characterPath);
  need("bubbles.partnerPath", bubbles.partnerPath);
  if (bubbles.integrated) {
    need("bubbles.integrated.assetPath", bubbles.integrated.assetPath);
    bubbles.integrated.bubbles.forEach((bubble, index) => {
      need(`bubbles.integrated.bubbles[${index}].path`, bubble.path);
      need(`bubbles.integrated.bubbles[${index}].geometryPath`, bubble.geometryPath);
    });
  }
}

/**
 * 없어도 받아들이는 슬롯. 이 슬롯이 생기기 전에 만든 엔진 결과를 계속 열기 위한 것이다.
 * 빠진 값은 채우지 않고 비워 둔다(iOS는 Android 값을 이어받는다). 계약을 느슨하게 만들므로 같은 사정이 있는 id만 하나씩 더한다.
 */
const slotsMissingInOlderResults: ReadonlySet<string> = new Set([iosSectionTitleSlotId]);

/**
 * 빠진 색 슬롯은 "앱 기본값"으로 채운다. 색은 앱 레시피가 계산할 수 있어 엔진이 모든 색 슬롯을 나열하지 않아도 된다.
 * 이미지·말풍선 슬롯이 빠지면 그림이 없는 것이므로 지금처럼 거절한다.
 */
function fillMissingColorSlots(manifest: EngineResultManifest, expected: ExpectedEngineSlots) {
  for (const platform of platforms) {
    const seen = new Set(manifest.slots[platform].map((slot) => slot.slotId));
    for (const { slotId, role, kind, section = "", group = "", label = role } of expected[platform]) {
      if (kind !== "color" || seen.has(slotId) || slotsMissingInOlderResults.has(slotId)) continue;
      manifest.slots[platform].push({ slotId, role, section, group, platform, label, status: "app-default", kind });
    }
  }
}

function attachColorIntent(manifest: EngineResultManifest, raw: Raw, expected: ExpectedEngineSlots) {
  // 투명도 슬롯은 kind가 color지만 값이 색이 아니라 숫자다.
  const colorRoles = new Set(platforms.flatMap((platform) => expected[platform]).filter((slot) => slot.kind === "color" && !slot.role.endsWith("_alpha")).map((slot) => slot.role));
  const { intent, notes } = readColorIntent(raw.colorIntent, colorRoles);
  if (intent) manifest.colorIntent = intent;
  const allNotes = [...new Set([...readColorIntentNotes(raw.colorIntentNotes), ...notes])];
  if (allNotes.length) manifest.colorIntentNotes = allNotes;
}

/** 임의 슬롯 id, 다른 플랫폼 id, 역할·종류가 다른 슬롯, 빠진 이미지 슬롯을 거절한다. */
function checkSlotList(manifest: EngineResultManifest, expected: ExpectedEngineSlots, issues: IssueList) {
  for (const platform of platforms) {
    const byId = new Map(expected[platform].map((slot) => [slot.slotId, slot]));
    const seen = new Set<string>();
    manifest.slots[platform].forEach((slot, index) => {
      const path = `slots.${platform}[${index}]`;
      const known = byId.get(slot.slotId);
      if (!known) issues.add(`${path}.slotId`, `${platform}에 없는 슬롯 id: ${slot.slotId}`);
      else {
        if (known.role !== slot.role) issues.add(`${path}.role`, `슬롯 ${slot.slotId}의 역할은 ${known.role}이어야 합니다(받은 값: ${slot.role})`);
        if (known.kind !== slot.kind) issues.add(`${path}.kind`, `슬롯 ${slot.slotId}의 종류는 ${known.kind}이어야 합니다(받은 값: ${slot.kind})`);
      }
      seen.add(slot.slotId);
    });
    const missing = [...byId.keys()].filter((id) => !seen.has(id) && !slotsMissingInOlderResults.has(id));
    if (missing.length) issues.add(`slots.${platform}`, `빠진 ${platform} 슬롯 ${missing.length}개: ${missing.slice(0, 5).join(", ")}${missing.length > 5 ? " 외" : ""}`);
  }
}

/** 결과를 화면에 조립할 때 받는 파일 전부(두 플랫폼 슬롯·말풍선 재료·배경 후보). 관리자 프록시도 이 목록만 통과시킨다. */
export function listResultAssetPaths(manifest: EngineResultManifest): string[] {
  return [...new Set([
    ...listSlotAssetPaths(manifest, "ios"),
    ...listSlotAssetPaths(manifest, "android"),
    ...listBubbleMaterialPaths(manifest),
    ...(manifest.backgroundCandidates ?? []).flatMap((candidate) => candidate.status === "ready" && candidate.assetPath ? [candidate.assetPath] : []),
  ])];
}
