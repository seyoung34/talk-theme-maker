import type { EngineBubbleCompose, EngineResultManifest } from "../manifest";
import { composeInputFromManifest } from "./composeInput";
import { createPlannedConfigs } from "./planned";
import type { ImageSize } from "./placement";
import type { RgbaImage } from "./stretch";

/**
 * 매니페스트 + 읽어 온 이미지 → 합성의 시작 설정(`createPlannedConfigs` 결과). 순수 함수이고 DOM이 없다(합치기 3-3).
 * 이미지를 읽는 쪽(`dom/`)이 `LoadedArtwork`를 만들어 넘긴다.
 *
 * **출처 규칙(0021, 리뷰 후속)**: `continuation`·`partner`·`partnerPath`는 항상 **매니페스트의 값**이다. factory 화면은 계획(`plan`)만 읽고
 * 상대 이미지는 "적용값이 없으면 마지막 성공한 `partner-N`"으로 물러나지만, 원본은 그런 후퇴를 하지 않는다. 두 출처가 다르면 매니페스트가 이긴다.
 * 이 파일은 `ComposePlan`을 직접 만들지 않는다(`composeInputFromManifest`만 만든다). 그래서 `planned.ts`가 말한 가드가 필요한 새 경로가 아니다.
 */

/** 이미지 한 장: 파일, 크기(불투명 상자 포함), RGBA 마스크. */
export type LoadedArtwork = { file: File; size: ImageSize; mask: RgbaImage };

export type ComposeDiagnosticCode =
  /** `compose.generated`가 명시적으로 false였지만 true로 강제했다(원본에 샘플 부품 PNG가 없다). */
  | "generated-forced"
  /** `compose`의 필드가 없거나 몰라서 기본값으로 물러났다. */
  | "compose-fallback"
  /** 생성 작업이 쓸 수 없는 원형이라 다른 원형으로 바꿨다(알림 문장 그대로). */
  | "archetype-notice";

export type ComposeDiagnostic = { code: ComposeDiagnosticCode; message: string; field?: keyof EngineBubbleCompose };

export type PlannedBubbles = ReturnType<typeof createPlannedConfigs>;

export type PlanEngineBubblesResult =
  | { ok: true; planned: PlannedBubbles; diagnostics: ComposeDiagnostic[] }
  | { ok: false; issues: string[]; diagnostics: ComposeDiagnostic[] };

export function planEngineBubbles(manifest: EngineResultManifest, artwork: { character: LoadedArtwork; partner?: LoadedArtwork }): PlanEngineBubblesResult {
  const diagnostics: ComposeDiagnostic[] = [];
  const input = composeInputFromManifest(manifest);
  if (!input) return { ok: false, issues: ["일체형 결과는 합성하지 않습니다."], diagnostics };
  if (input.hasPartnerImage && !artwork.partner) return { ok: false, issues: [`상대 이미지(${manifest.bubbles.partnerPath})를 읽지 못했습니다.`], diagnostics };

  for (const field of input.fallbacks) diagnostics.push({ code: "compose-fallback", field, message: `compose.${field}이(가) 없어 기본값을 썼습니다.` });
  // 데모 결과(`generated:false`)도 생성 작업 규칙으로 합성한다: 원본에 샘플 부품 PNG가 없고, 데모 결과는 사용자에게 보이지 않는다.
  if (input.artwork.generated === false) {
    diagnostics.push({ code: "generated-forced", field: "generated", message: "compose.generated가 false였지만 원본에 샘플 부품 이미지가 없어 true로 강제했습니다." });
  }

  const partner = input.hasPartnerImage ? artwork.partner : undefined;
  let planned: PlannedBubbles;
  try {
    planned = createPlannedConfigs(input.plan, artwork.character.file, {
      ...input.artwork,
      generated: true,
      characterSize: artwork.character.size,
      characterMask: artwork.character.mask,
      ...(partner ? { partnerFile: partner.file, partnerSize: partner.size, partnerMask: partner.mask } : {}),
    });
  } catch (cause) {
    return { ok: false, issues: [`합성 설정을 만들지 못했습니다: ${cause instanceof Error ? cause.message : String(cause)}`], diagnostics };
  }
  if (planned.notice) diagnostics.push({ code: "archetype-notice", message: planned.notice });
  return { ok: true, planned, diagnostics };
}
