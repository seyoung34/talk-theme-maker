import { isEngineStyleTemplateId } from "@/lib/theme/engineResult/styleTemplates";

/**
 * Shared rules for the hidden style wording (contract v1). The engine makes the final decision; these checks give admins an early answer.
 * Never put real wording in this repository: it is public.
 */
export const STYLE_SCHEMA = 1;
export const STYLE_MAX_BYTES = 32768;
/** Whole request: the definition may arrive as \uXXXX escapes, up to six bytes a character, plus the note or concept. */
export const STYLE_REQUEST_MAX_BYTES = 262144;
export const styleLimits = { planDirection: 3000, fixedSentence: 450, ownWords: 40, ownWord: 30, note: 200, subject: 200, scenes: 1500, states: 1500, drawing: 1500 } as const;
export const tabSheetKeys = ["subject", "scenes", "states", "drawing"] as const;
export type StyleTabSheet = Record<(typeof tabSheetKeys)[number], string>;
export type StyleDefinition = {
  planDirection: string; ownWords: string[]; fixedSentence?: string;
  tabSheet?: StyleTabSheet; squareBubbles?: boolean; pixelBlocks?: boolean;
};
export type StyleIssue = { path: string; message: string };
export type StyleVersion = { version: number; definition: StyleDefinition; note: string; createdAt: string };
export type StylePreview = { planner: { instructions: string; input: string }; images: { commonStyleLine: string; tabIcons: string } };

// Line breaks, tabs, control characters, line separators, angle brackets and the private use area.
const forbidden = /[\u0000-\u001f\u007f-\u009f\u2028\u2029<>\ue000-\uf8ff]/;
const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);

/** Trims outer spaces, then checks. Issues name the field but never repeat its text. */
export function parseStyleDefinition(input: unknown): { ok: true; definition: StyleDefinition } | { ok: false; issues: StyleIssue[] } {
  const issues: StyleIssue[] = [];
  const add = (path: string, message: string) => { issues.push({ path, message }); };
  if (!isRecord(input)) return { ok: false, issues: [{ path: "", message: "그림체 문구 형식이 올바르지 않습니다." }] };
  const text = (value: unknown, path: string, max: number) => {
    const trimmed = typeof value === "string" ? value.trim() : "";
    if (!trimmed) add(path, "내용을 입력해 주세요.");
    else if (trimmed.length > max) add(path, `${max.toLocaleString("ko-KR")}자 이하로 입력해 주세요.`);
    else if (forbidden.test(trimmed)) add(path, "줄바꿈, 탭, 꺾쇠(< >), 특수 제어문자는 쓸 수 없습니다.");
    return trimmed;
  };
  const known = ["planDirection", "fixedSentence", "ownWords", "tabSheet", "squareBubbles", "pixelBlocks"];
  if (Object.keys(input).some(key => !known.includes(key))) add("", "지원하지 않는 항목이 있습니다.");
  const definition: StyleDefinition = { planDirection: text(input.planDirection, "planDirection", styleLimits.planDirection), ownWords: [] };
  if (input.fixedSentence !== undefined) definition.fixedSentence = text(input.fixedSentence, "fixedSentence", styleLimits.fixedSentence);
  if (!Array.isArray(input.ownWords) || input.ownWords.length < 1 || input.ownWords.length > styleLimits.ownWords) add("ownWords", `단어를 1~${styleLimits.ownWords}개 입력해 주세요.`);
  else {
    definition.ownWords = input.ownWords.map(word => text(word, "ownWords", styleLimits.ownWord));
    if (new Set(definition.ownWords).size !== definition.ownWords.length) add("ownWords", "같은 단어가 두 번 들어 있습니다.");
  }
  if (input.tabSheet !== undefined) {
    const sheet = input.tabSheet;
    if (!isRecord(sheet) || Object.keys(sheet).some(key => !(tabSheetKeys as readonly string[]).includes(key))) add("tabSheet", "탭 아이콘 문구 형식이 올바르지 않습니다.");
    else definition.tabSheet = Object.fromEntries(tabSheetKeys.map(key => [key, text(sheet[key], `tabSheet.${key}`, styleLimits[key])])) as StyleTabSheet;
  }
  for (const key of ["squareBubbles", "pixelBlocks"] as const) {
    if (input[key] === undefined) continue;
    if (typeof input[key] !== "boolean") add(key, "켜기 또는 끄기만 고를 수 있습니다.");
    else definition[key] = input[key];
  }
  // Longest id and version, so a definition that passes here always fits in a real request.
  if (!issues.length && new TextEncoder().encode(serializeStyle("a".repeat(40), 1000000, definition)).length > STYLE_MAX_BYTES) add("", "그림체 문구가 너무 큽니다.");
  return issues.length ? { ok: false, issues } : { ok: true, definition };
}

/** The `style` form field of the engine request. id and version always come from the arguments, never from the stored JSON. */
export function serializeStyle(id: string, version: number, definition: object): string {
  return JSON.stringify({ ...definition, schema: STYLE_SCHEMA, id, version });
}

export function exportStyleFile(id: string, definition: StyleDefinition): string {
  return `${JSON.stringify({ schema: STYLE_SCHEMA, id, definition }, null, 2)}\n`;
}

export function importStyleFile(source: string, expectedId: string): StyleDefinition {
  let file: unknown;
  try { file = JSON.parse(source.replace(/^\ufeff/, "")); } catch { throw new Error("JSON 파일을 읽을 수 없습니다."); }
  if (!isRecord(file) || Object.keys(file).some(key => !["schema", "id", "definition"].includes(key))) throw new Error("그림체 JSON 형식이 아닙니다.");
  if (file.schema !== STYLE_SCHEMA) throw new Error("지원하지 않는 형식 버전입니다.");
  if (!isEngineStyleTemplateId(file.id) || file.id !== expectedId) throw new Error(`이 카드의 그림체 ID(${expectedId})와 파일의 ID가 다릅니다.`);
  const parsed = parseStyleDefinition(file.definition);
  if (!parsed.ok) throw new Error(parsed.issues.map(issue => (issue.path ? `${issue.path}: ` : "") + issue.message).join(" "));
  return parsed.definition;
}
