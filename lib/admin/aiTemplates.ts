import { isEngineStyleTemplateId } from "@/lib/theme/engineResult/styleTemplates";

export const thumbnailBucket = "ai-template-thumbnails";
export const slugPattern = /^[a-z0-9][a-z0-9-]{1,39}$/;
export type AiTemplateRow = {
  id: string; slug: string; title: string; prompt_ko: string; subject_highlight: string;
  style_template_id: string | null; style_version: number | null; thumbnail_path: string | null; is_public: boolean; sort_order: number; updated_at?: string;
};
export function validThumbnailPath(path: unknown): path is string {
  return typeof path === "string" && (/^\/images\/ai-templates\/(handdrawn|paper|pixel|glossy-3d|silly-doodle)\.webp$/.test(path) || /^ai-templates\/[a-z0-9][a-z0-9-]{1,39}\/[a-f0-9]{64}\.webp$/.test(path));
}
export function parseTemplateBody(input: unknown, previous?: AiTemplateRow): AiTemplateRow {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new Error("입력 형식이 올바르지 않습니다.");
  const body = input as Record<string, unknown>;
  const fields = { slug: "slug", title: "title", promptKo: "prompt_ko", subjectHighlight: "subject_highlight", styleTemplateId: "style_template_id", styleVersion: "style_version", thumbnailPath: "thumbnail_path", is_public: "is_public", sortOrder: "sort_order" };
  if (Object.keys(body).some(key => !Object.hasOwn(fields, key))) throw new Error("지원하지 않는 항목입니다.");
  const row = { subject_highlight: "", style_template_id: null, style_version: null, thumbnail_path: null, is_public: false, sort_order: 0, ...previous } as AiTemplateRow;
  for (const [key, column] of Object.entries(fields)) if (key in body) Object.assign(row, { [column]: body[key] });
  // A version belongs to one style: picking another style must not keep the old number.
  if (!("styleVersion" in body) && row.style_template_id !== (previous?.style_template_id ?? null)) row.style_version = null;
  if (typeof row.slug !== "string" || !slugPattern.test(row.slug)) throw new Error("슬러그는 영문 소문자·숫자·하이픈 2~40자로 입력해 주세요.");
  if (typeof row.title !== "string" || !row.title.trim() || [...row.title.trim()].length > 40) throw new Error("제목은 1~40자로 입력해 주세요.");
  if (typeof row.prompt_ko !== "string" || !row.prompt_ko.trim() || [...row.prompt_ko.trim()].length > 500) throw new Error("프롬프트는 1~500자로 입력해 주세요.");
  if (typeof row.subject_highlight !== "string" || !row.prompt_ko.includes(row.subject_highlight)) throw new Error("강조 문구는 프롬프트에 포함되어야 합니다.");
  if (row.style_template_id !== null && !isEngineStyleTemplateId(row.style_template_id)) throw new Error("그림체 ID는 영문 소문자·숫자·하이픈 2~40자로 입력해 주세요.");
  if (row.style_version !== null && (!row.style_template_id || !Number.isInteger(row.style_version) || row.style_version < 1 || row.style_version > 1_000_000)) throw new Error("그림체 버전이 올바르지 않습니다.");
  if (typeof row.is_public !== "boolean" || !Number.isInteger(row.sort_order) || row.sort_order < -2147483648 || row.sort_order > 2147483647) throw new Error("공개 여부 또는 정렬 순서가 올바르지 않습니다.");
  if (row.thumbnail_path !== null && !validThumbnailPath(row.thumbnail_path)) throw new Error("썸네일 경로가 올바르지 않습니다.");
  if (row.thumbnail_path?.startsWith("ai-templates/") && row.thumbnail_path.split("/")[1] !== row.slug) throw new Error("썸네일 경로의 슬러그가 템플릿과 일치해야 합니다.");
  if (row.is_public && !row.thumbnail_path) throw new Error("공개하려면 썸네일이 필요합니다.");
  if (row.is_public && row.style_template_id && !row.style_version) throw new Error("공개하려면 먼저 그림체 문구 버전을 공개해 주세요.");
  return row;
}
/** The card state an admin was looking at when they clicked. */
export type AiTemplateExpectation = { styleTemplateId: string | null; styleVersion: number | null; isPublic: boolean };
const stateKeys = ["styleTemplateId", "styleVersion", "is_public"];
/** Splits `expected` off a PATCH body. Changes to the style, its version or visibility must say what they were based on. */
export function readExpectation(input: unknown): { changes: unknown; expected: AiTemplateExpectation | null } {
  if (!input || typeof input !== "object" || Array.isArray(input)) return { changes: input, expected: null };
  const { expected, ...changes } = input as Record<string, unknown>;
  if (expected === undefined) {
    if (stateKeys.some(key => Object.hasOwn(changes, key))) throw new Error("화면을 새로고침한 뒤 다시 시도해 주세요.");
    return { changes, expected: null };
  }
  const value = (expected ?? {}) as Partial<AiTemplateExpectation>;
  if (!(value.styleTemplateId === null || typeof value.styleTemplateId === "string") || !(value.styleVersion === null || Number.isInteger(value.styleVersion)) || typeof value.isPublic !== "boolean") throw new Error("입력 형식이 올바르지 않습니다.");
  return { changes, expected: { styleTemplateId: value.styleTemplateId, styleVersion: value.styleVersion as number | null, isPublic: value.isPublic } };
}
/** Everything here is public. Keep `style_version` and any style wording out. */
export function publicTemplate(row: AiTemplateRow, thumbnailUrl: string | null) {
  return { slug: row.slug, title: row.title, promptKo: row.prompt_ko, subjectHighlight: row.subject_highlight,
    styleTemplateId: isEngineStyleTemplateId(row.style_template_id) ? row.style_template_id : undefined,
    thumbnailUrl, sortOrder: row.sort_order };
}
export function validateWebp(bytes: Uint8Array, mime: string) {
  if (mime !== "image/webp" || bytes.length < 20 || bytes.length > 2097152) throw new Error("2MB 이하 WebP 이미지를 올려 주세요.");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const text = (start: number, end: number) => String.fromCharCode(...bytes.slice(start, end));
  if (text(0, 4) !== "RIFF" || text(8, 12) !== "WEBP" || view.getUint32(4, true) !== bytes.length - 8 || !["VP8 ", "VP8L", "VP8X"].includes(text(12, 16))) throw new Error("올바른 WebP 이미지가 아닙니다.");
  const kind = text(12, 16);
  let width = 0; let height = 0;
  if (kind === "VP8X" && bytes.length >= 30) {
    width = 1 + bytes[24] + (bytes[25] << 8) + (bytes[26] << 16);
    height = 1 + bytes[27] + (bytes[28] << 8) + (bytes[29] << 16);
  } else if (kind === "VP8L" && bytes.length >= 25 && bytes[20] === 0x2f) {
    const bits = view.getUint32(21, true);
    width = 1 + (bits & 0x3fff); height = 1 + ((bits >>> 14) & 0x3fff);
  } else if (kind === "VP8 " && bytes.length >= 30 && bytes[23] === 0x9d && bytes[24] === 1 && bytes[25] === 0x2a) {
    width = view.getUint16(26, true) & 0x3fff; height = view.getUint16(28, true) & 0x3fff;
  }
  if (!width || !height || width > 4096 || height > 4096) throw new Error("이미지 크기는 가로·세로 4096픽셀 이하여야 합니다.");
}
