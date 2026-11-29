import type { EngineBubbleAxes } from "../manifest";

/**
 * 말풍선 합성 코드가 factory-v2의 `@/contracts`(zod)에서 쓰던 타입을 손으로 옮긴 곳.
 * 원본에는 `zod`가 없으므로 값 검증이 필요한 곳은 타입 가드로 바꿨다. 원본 계약은 factory-v2의
 * `src/contracts/{bubbles,plan,project}.ts`다.
 */

export type BubbleSide = "me" | "you";
export type BubbleVariant = "first" | "group";

/** 배치 규칙이 아는 말풍선 원형 4종. */
export const archetypeIds = ["corner-companion", "edge-lean", "body-bubble", "below-speaker"] as const;
export type ArchetypeId = (typeof archetypeIds)[number];

/** 이어지는(2번째 이후) 말풍선에 무엇을 싣는지. */
export type ContinuationStyle = "body-only" | "small-prop";
/** 상대(you) 쪽에 무엇을 보여 주는지. */
export type PartnerStyle = "other-pose" | "body-only" | "other-character";
/** 컨셉이 정한 자세 종류. */
export type PoseKind = "sitting" | "lying-on-edge" | "standing" | "hanging" | "peeking" | "other";
export const poseKinds: readonly PoseKind[] = ["sitting", "lying-on-edge", "standing", "hanging", "peeking", "other"];

/** 말풍선 본체·접촉·위치 세 축. 매니페스트의 `bubbles.axes`와 같은 모양이다. */
export type BubbleAxes = EngineBubbleAxes;

/** 늘림점 하나와 글자 영역 여백(아트워크 픽셀, 안드로이드 9-patch 표시 테두리 제외). */
export type BubbleGeometry = {
  stretch: { x: number; y: number };
  contentInsets: { top: number; right: number; bottom: number; left: number };
};

export function isBubbleGeometry(value: unknown): value is BubbleGeometry {
  if (typeof value !== "object" || value === null) return false;
  const { stretch, contentInsets } = value as { stretch?: unknown; contentInsets?: unknown };
  const pixel = (n: unknown) => typeof n === "number" && Number.isInteger(n) && n >= 0;
  const has = (obj: unknown, keys: readonly string[]) => typeof obj === "object" && obj !== null && keys.every((key) => pixel((obj as Record<string, unknown>)[key]));
  return has(stretch, ["x", "y"]) && has(contentInsets, ["top", "right", "bottom", "left"]);
}

/** 옛 계획이 쓰던 원형 id. 현재 id로 바꾸는 곳은 여기뿐이다(factory-v2 `legacyArchetypeIds`). */
export const legacyArchetypeIds: Readonly<Record<string, ArchetypeId>> = {
  face: "corner-companion",
  "large-face-standing": "corner-companion",
  hug: "edge-lean",
  peek: "edge-lean",
  thought: "below-speaker",
  stretch: "body-bubble",
  "stretch-body": "body-bubble",
};

/** 현재 id와 옛 id를 모두 받아 현재 id를 돌려준다. 모르는 값이면 `undefined`. */
export function readArchetypeId(value: unknown): ArchetypeId | undefined {
  if (typeof value !== "string") return undefined;
  if ((archetypeIds as readonly string[]).includes(value)) return value as ArchetypeId;
  return Object.hasOwn(legacyArchetypeIds, value) ? legacyArchetypeIds[value] : undefined;
}

/** 옛 원형 id를 3축으로 읽는 표(factory-v2 `archetypeAxes`, 결정 0008). */
const archetypeAxes: Readonly<Record<ArchetypeId, BubbleAxes>> = {
  "corner-companion": { body: "independent", contact: "apart", position: "top-right" },
  "edge-lean": { body: "independent", contact: "overlap-front", position: "top-right" },
  "body-bubble": { body: "character-body", contact: "fused", position: "top-left" },
  "below-speaker": { body: "independent", contact: "apart", position: "bottom-right" },
};

export function axesFromArchetype(id: ArchetypeId): BubbleAxes {
  return { ...archetypeAxes[id] };
}

/** 3축만 알 때 가장 가까운 원형(factory-v2 `closestArchetype`). 손실 변환이라 `compose.archetype`이 없을 때만 쓴다. */
export function closestArchetype(axes: BubbleAxes): ArchetypeId {
  if (axes.body === "character-body") return "body-bubble";
  if (axes.position === "bottom-right" || axes.position === "bottom-left") return "below-speaker";
  if (axes.contact === "apart" || axes.contact === "fused") return "corner-companion";
  return "edge-lean";
}
