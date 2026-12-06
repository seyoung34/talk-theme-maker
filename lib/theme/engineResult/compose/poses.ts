import { axesFromArchetype, type ArchetypeId, type BubbleAxes, type PoseKind } from "./types";
import type { PlacementMode } from "./placement";

/**
 * factory-v2 `harness/compose/poses.ts`에서 합성이 쓰는 부분만 옮겼다.
 * 이미지 생성 프롬프트용 포즈 문장(`archetypePose`, 파트너 포즈 목록, `operatorPose` 등)은 엔진의 일이라 가져오지 않았다.
 */

/** 원형마다 주 포즈가 쓰는 3축. corner-companion은 본체 위 가장자리에 엎드린 포즈라 접촉·위치가 따로 정해져 있다. */
export const archetypeMainAxes: Record<ArchetypeId, BubbleAxes> = {
  "corner-companion": { body: "independent", contact: "touching", position: "top-right" },
  "edge-lean": axesFromArchetype("edge-lean"),
  "body-bubble": axesFromArchetype("body-bubble"),
  "below-speaker": axesFromArchetype("below-speaker"),
};

/** Axes the main pose of an archetype is written for. */
export function poseAxes(id: ArchetypeId): BubbleAxes {
  return { ...archetypeMainAxes[id] };
}

/** A pose that lies on the body's top edge: independent body, touching or overlapping the front, on a top corner. */
export function restsOnTopEdge(axes: BubbleAxes): boolean {
  return axes.body === "independent" && (axes.contact === "touching" || axes.contact === "overlap-front") && (axes.position === "top-right" || axes.position === "top-left");
}

/** 자세 문장이 말풍선 가장자리와 맺는 관계. 엔진은 영어 문장 대신 이 열거형만 내보낸다(결정 0021). */
export type PoseContact = "on-edge" | "beside";
export const poseContacts: readonly PoseContact[] = ["on-edge", "beside"];

const BESIDE = /\b(?:beside|next to|alongside|by the side of|near)\b/i;
const ON_EDGE = /\b(?:perched|(?:on|onto|atop|over|upon)\b[^.;]*\b(?:edge|ledge|corner|rim|top|surface|bubble))\b/i;

/**
 * How a stated pose relates to the bubble edge, from its words: "beside" (next to it, so it floats), "on-edge" (on, atop, over,
 * perched on the edge/corner/top/rim), or null when the text says neither. "beside" wins over "on-edge".
 */
export function poseContact(text: string | undefined): PoseContact | null {
  if (!text) return null;
  if (BESIDE.test(text)) return "beside";
  return ON_EDGE.test(text) ? "on-edge" : null;
}

/**
 * Placement that matches a stated pose kind, from the already-decided contact. lying-on-edge rests on the top edge (ledge);
 * sitting, standing and other use the solver-tested corner-companion floating placement, except that an `on-edge` contact rests
 * on the top border (ledge). hanging and peeking are not supported in real mode yet: the nearest supported placement is used
 * and a notice says so.
 */
export function placementForPoseContact(kind: PoseKind, contact: PoseContact | null | undefined): { mode: PlacementMode; notice?: string } {
  switch (kind) {
    case "lying-on-edge": return { mode: "ledge" };
    case "hanging": return { mode: "ledge", notice: "pose kind hanging is not supported yet; placed on the edge (ledge)" };
    case "peeking": return { mode: "floating", notice: "pose kind peeking is not supported yet; placed as a floating corner companion" };
    default: return { mode: contact === "on-edge" ? "ledge" : "floating" };
  }
}

/** factory-v2와 같은 모양: 자세 문장이 있으면 그 문장에서 접촉을 읽는다. */
export function placementForPoseKind(kind: PoseKind, poseText?: string): { mode: PlacementMode; notice?: string } {
  return placementForPoseContact(kind, poseContact(poseText));
}
