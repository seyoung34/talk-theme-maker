import type { ThemeColorSeeds } from "@/lib/theme/colorSeeds";
import type { ThemeResourceRole } from "@/lib/theme/types";
import type { EngineResultManifest } from "./manifest";

/**
 * 엔진이 색에 대해 말하는 두 가지(`manifest.colorIntent`, schema 1).
 *
 * - `seeds`: 앱 레시피가 계산에 쓰는 **재료**. 최종 색과 대비는 앱이 정하고, 레시피가 좋아지면 결과도 따라간다.
 * - `overrides`: 앱이 그대로 지키는 **예외**. 사용자가 직접 고른 색처럼 고정한다.
 *
 * 이 필드가 있으면 슬롯에 적힌 색(`status: "color"`)은 더 이상 고정값이 아니다. 빠진 시드를 채우는 데만 쓴다.
 * 필드가 없는 결과(엔진 0.9.0 이하)는 예전 규칙 그대로 읽는다.
 */
export const ENGINE_COLOR_INTENT_SCHEMA = 1;

export const engineColorSeedKeys = ["accent", "bubbleMe", "bubbleYou", "outline", "mainSurface", "chatSurface", "lockSurface", "ink"] as const;
export type EngineColorSeedKey = (typeof engineColorSeedKeys)[number];
/** 모두 소문자 `#rrggbb`. */
export type EngineColorSeeds = Partial<Record<EngineColorSeedKey, string>>;
export type EngineColorOverride = {
  role: ThemeResourceRole;
  hex: string;
  /** 이 색이 놓이는 바탕의 역할. 앱이 대비를 확인하는 데 쓴다. */
  against?: ThemeResourceRole;
  reason?: string;
};
export type EngineColorIntent = { schema: typeof ENGINE_COLOR_INTENT_SCHEMA; seeds: EngineColorSeeds; overrides: EngineColorOverride[] };

const maxOverrides = 100;
const maxNotes = 50;
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const readHex = (value: unknown) => (typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : undefined);
const clip = (value: unknown) => (typeof value === "string" ? value : typeof value).slice(0, 60);

/**
 * `colorIntent`를 관대하게 읽는다. 틀린 항목은 그 항목만 버리고 이유를 `notes`에 남긴다. 결과 전체를 거절하지 않는다.
 * `schema`가 다르면 뜻을 알 수 없으므로 필드 전체를 없는 것으로 본다.
 */
export function readColorIntent(value: unknown, colorRoles: ReadonlySet<string>): { intent?: EngineColorIntent; notes: string[] } {
  if (value === undefined) return { notes: [] };
  const notes: string[] = [];
  const note = (message: string) => { if (notes.length < maxNotes) notes.push(message); };
  if (!isRecord(value)) return { notes: ["colorIntent: 객체가 아니어서 무시했습니다"] };
  if (value.schema !== ENGINE_COLOR_INTENT_SCHEMA) return { notes: [`colorIntent.schema: ${ENGINE_COLOR_INTENT_SCHEMA}만 읽습니다. 필드 전체를 무시했습니다`] };

  const seeds: EngineColorSeeds = {};
  if (isRecord(value.seeds)) {
    for (const key of engineColorSeedKeys) {
      if (value.seeds[key] === undefined) continue;
      const hex = readHex(value.seeds[key]);
      if (hex) seeds[key] = hex;
      else note(`colorIntent.seeds.${key}: #rrggbb가 아니어서 무시했습니다`);
    }
  } else if (value.seeds !== undefined) note("colorIntent.seeds: 객체가 아니어서 무시했습니다");

  const overrides: EngineColorOverride[] = [];
  const seen = new Set<string>();
  if (value.overrides !== undefined && !Array.isArray(value.overrides)) note("colorIntent.overrides: 배열이 아니어서 무시했습니다");
  const list: unknown[] = Array.isArray(value.overrides) ? value.overrides : [];
  if (list.length > maxOverrides) note(`colorIntent.overrides: ${maxOverrides}개까지만 읽었습니다(받은 개수: ${list.length})`);
  list.slice(0, maxOverrides).forEach((entry, index) => {
    const path = `colorIntent.overrides[${index}]`;
    if (!isRecord(entry)) return note(`${path}: 객체가 아니어서 무시했습니다`);
    const role = typeof entry.role === "string" && colorRoles.has(entry.role) ? entry.role as ThemeResourceRole : undefined;
    if (!role) return note(`${path}.role: 모르는 색 역할이라 무시했습니다: ${clip(entry.role)}`);
    const hex = readHex(entry.hex);
    if (!hex) return note(`${path}.hex: #rrggbb가 아니어서 무시했습니다: ${role}`);
    if (seen.has(role)) return note(`${path}.role: 앞에 나온 역할이라 무시했습니다: ${role}`);
    seen.add(role);
    const against = typeof entry.against === "string" && colorRoles.has(entry.against) ? entry.against as ThemeResourceRole : undefined;
    if (entry.against !== undefined && !against) note(`${path}.against: 모르는 색 역할이라 대비를 확인하지 않습니다: ${clip(entry.against)}`);
    const reason = typeof entry.reason === "string" && entry.reason ? entry.reason.slice(0, 200) : undefined;
    overrides.push({ role, hex, ...(against ? { against } : {}), ...(reason ? { reason } : {}) });
  });
  return { intent: { schema: ENGINE_COLOR_INTENT_SCHEMA, seeds, overrides }, notes };
}

/** 이미 읽어 정리한 매니페스트를 다시 읽을 때(서버 → 브라우저 → 조립) 앞에서 남긴 기록을 이어받는다. */
export function readColorIntentNotes(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((note): note is string => typeof note === "string").slice(0, maxNotes).map((note) => note.slice(0, 300)) : [];
}

/** 슬롯에 적힌 역할의 색. 두 플랫폼 중 먼저 찾은 값이다. */
export function engineSlotColor(manifest: EngineResultManifest, role: ThemeResourceRole): string | undefined {
  for (const slot of [...manifest.slots.ios, ...manifest.slots.android]) if (slot.status === "color" && slot.role === role) return slot.hex;
  return undefined;
}

/** `palette[3]`이 기획이 고른 강조색이다. 없으면 엔진이 강조 슬롯에 글자색을 넣으므로 강조색으로 보지 않는다. */
function legacyAccent(manifest: EngineResultManifest) {
  const planned = readHex(manifest.plan.palette[3]);
  return planned && (engineSlotColor(manifest, "feature_primary_color") ?? planned);
}

/** 이 결과의 색 시드. `colorIntent`에 없는 바탕색·강조색은 슬롯에 적힌 색으로 채운다. */
export function resolveEngineColorSeeds(manifest: EngineResultManifest): EngineColorSeeds {
  const { colorIntent } = manifest;
  if (!colorIntent) {
    const accent = legacyAccent(manifest);
    return accent ? { accent } : {};
  }
  const fromSlots: EngineColorSeeds = {
    accent: legacyAccent(manifest),
    mainSurface: engineSlotColor(manifest, "main_background_color"),
    chatSurface: engineSlotColor(manifest, "chat_background_color"),
    lockSurface: engineSlotColor(manifest, "passcode_background_color"),
  };
  return Object.fromEntries(Object.entries({ ...fromSlots, ...colorIntent.seeds }).filter(([, hex]) => hex !== undefined));
}

/**
 * 초안에 저장해 자동 배색이 계속 쓸 시드. `colorIntent`가 없는 다크 결과는 엔진의 강조색이 이미 고정돼 있으므로
 * 저장하지 않는다(예전과 같은 색을 지킨다).
 */
export function draftColorSeeds(manifest: EngineResultManifest): ThemeColorSeeds | undefined {
  if (!manifest.colorIntent && manifest.plan.mode === "dark" && engineSlotColor(manifest, "feature_primary_color")) return undefined;
  const { accent, ink, lockSurface } = resolveEngineColorSeeds(manifest);
  const seeds: ThemeColorSeeds = { ...(accent ? { accent } : {}), ...(ink ? { ink } : {}), ...(lockSurface ? { lockSurface } : {}) };
  return Object.keys(seeds).length ? seeds : undefined;
}
