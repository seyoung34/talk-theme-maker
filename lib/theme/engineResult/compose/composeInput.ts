import type { EngineBubbleCompose, EngineResultManifest } from "../manifest";
import { darkThemeSurface } from "@/lib/theme/themeMode";
import { engineSlotColor } from "../colorIntent";
import type { ComposePlan, PlannedArtwork } from "./planned";
import { closestArchetype } from "./types";

/**
 * 매니페스트(`plan`, `bubbles`, `bubbles.compose`)에서 합성 입력을 만든다. 호출하는 곳은 아직 없다(합치기 3-2).
 *
 * 결정 0021의 읽기 규칙: `compose`의 필드가 없거나 모르는 값이면 그 필드만 합성의 기본값으로 물러난다.
 *  - `archetype` 없음: 3축에서 가장 가까운 원형(`closestArchetype`, 손실 변환).
 *  - `generated` 없음: 생성 작업으로 본다(`true`). 샘플 부품 이미지(`/samples/*.png`)가 원본에 없어서, 부품이 필요한 원형은
 *    생성 작업 규칙대로 corner-companion으로 물러나는 쪽이 안전하다. `demo` 작업 결과를 `compose` 없이 받으면 factory 화면과 달라질 수 있다.
 *  - `bodyShape`·`poseKind`·`poseContact` 없음: 둥근 본체, 자세 규칙 없음(원형 기본 배치).
 *  - `characterFacing`·`partnerFacing` 없음: 합성이 이미지 마스크로 추정한다(`estimateFacingFromMask`).
 *
 * 이미지 크기·마스크·파일은 바이트가 필요해서 이 함수가 만들지 않는다(3-3의 몫). 돌려주는 `artwork`는 매니페스트에서 온 값뿐이다.
 */
export type ComposeInput = {
  plan: ComposePlan;
  artwork: Pick<PlannedArtwork, "bodyShape" | "generated" | "characterFacing" | "partnerFacing">;
  /** 상대 쪽에 별도 이미지가 있는지(`bubbles.partnerPath`). 있으면 호출한 쪽이 `partnerFile`·`partnerSize`를 채운다. */
  hasPartnerImage: boolean;
  /** 기본값으로 물러난 필드. 진단용이다. */
  fallbacks: (keyof EngineBubbleCompose)[];
};

/** 분리형 매니페스트만 받는다. 일체형은 합성하지 않으므로 `undefined`. */
export function composeInputFromManifest(manifest: EngineResultManifest): ComposeInput | undefined {
  const { bubbles, plan } = manifest;
  const seeds = manifest.colorIntent?.seeds ?? {};
  if (bubbles.mode !== "separated") return undefined;
  const compose: EngineBubbleCompose = bubbles.compose ?? {};
  const fallbacks: (keyof EngineBubbleCompose)[] = [];
  const archetype = compose.archetype ?? (fallbacks.push("archetype"), closestArchetype(bubbles.axes));
  const generated = compose.generated ?? (fallbacks.push("generated"), true);
  return {
    plan: {
      archetype,
      continuation: bubbles.continuation,
      partner: bubbles.partner,
      palette: plan.palette,
      ...(plan.mode === "dark" ? { darkChatSurface: seeds.chatSurface ?? engineSlotColor(manifest, "chat_background_color") ?? seeds.mainSurface ?? darkThemeSurface } : {}),
      ...(seeds.bubbleMe || seeds.bubbleYou ? { fills: { me: seeds.bubbleMe, you: seeds.bubbleYou } } : {}),
      ...(seeds.outline ? { outline: seeds.outline } : {}),
      ...(plan.bubbleBorder !== undefined ? { bubbleBorder: plan.bubbleBorder } : {}),
      ...(compose.poseKind !== undefined ? { poseKind: compose.poseKind } : {}),
      ...(compose.poseContact !== undefined ? { poseContact: compose.poseContact } : {}),
    },
    artwork: {
      generated,
      ...(compose.bodyShape !== undefined ? { bodyShape: compose.bodyShape } : {}),
      ...(compose.characterFacing !== undefined ? { characterFacing: compose.characterFacing } : {}),
      ...(compose.partnerFacing !== undefined ? { partnerFacing: compose.partnerFacing } : {}),
    },
    hasPartnerImage: bubbles.partnerPath !== undefined,
    fallbacks,
  };
}
