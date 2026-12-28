/**
 * 자동 배색이 배경 이미지 대신 재료로 쓰는 색. AI 결과의 `colorIntent.seeds`(없으면 기존 결과의 강조색)에서 온다.
 *
 * 화면에 그대로 칠하는 값이 아니다. 레시피가 실제 배경에 맞춰 대비를 보정한 뒤 쓴다. 편집기를 다시 열어도 같은 색이
 * 나오도록 `themeMode`처럼 초안에 함께 저장한다. 사용자가 직접 만든 테마에는 없다.
 */
export type ThemeColorSeeds = {
  /** 강조색. 색조만 지키고 밝기는 배경에 맞춘다. */
  accent?: string;
  /** 글자 색조. 읽히지 않으면 읽힐 때까지 어둡거나 밝게 하고, 그래도 안 되면 기본 글자색을 쓴다. */
  ink?: string;
  /** 잠금화면 이미지가 없을 때의 바탕색. */
  lockSurface?: string;
};

const seedKeys = ["accent", "ink", "lockSurface"] as const;

/** 저장본·외부 입력에서 읽는다. 틀린 값은 그 항목만 버리고, 남는 것이 없으면 `undefined`다. */
export function sanitizeColorSeeds(value: unknown): ThemeColorSeeds | undefined {
  if (!value || typeof value !== "object") return undefined;
  const raw = value as Record<string, unknown>;
  const seeds: ThemeColorSeeds = {};
  for (const key of seedKeys) {
    const color = raw[key];
    if (typeof color === "string" && /^#[0-9a-f]{6}$/i.test(color)) seeds[key] = color;
  }
  return Object.keys(seeds).length ? seeds : undefined;
}
