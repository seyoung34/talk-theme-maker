import { readArchetypeId, type ArchetypeId, type BubbleSide, type ContinuationStyle, type PartnerStyle, type PoseKind } from "./types";
import { getBubbleTextColorForFill } from "@/lib/theme/bubbleBuilder";
import { darkBubbleFill, darkTonalOutline } from "./darkFill";
import { createArchetypeConfigs } from "./archetypes";
import { restrictArchetypeForGenerated } from "./generatedArtwork";
import { placementForPoseContact, poseContact as readPoseContact, type PoseContact } from "./poses";
import type { BuilderSideConfig } from "./config";
import { estimateFacingFromMask, resolveFacing, type FacingDecision } from "./facing";
import { supportProfileFromMask, type Facing, type ImageSize, type PlacementMode } from "./placement";
import type { RgbaImage } from "./stretch";

/**
 * 합성이 읽는 계획 값. factory-v2의 `ThemePlan`(zod) 가운데 `createPlannedConfigs`가 실제로 읽는 필드만 옮겼다.
 * 원본에서는 매니페스트의 `plan`·`bubbles`·`bubbles.compose`에서 채운다(`composeInputFromManifest`).
 *
 * **가드 없음**: factory의 `ThemePlan.parse`가 하던 검증(원형 id·열거 값·palette 길이 상한 12·문자열 길이)을 여기서는 하지 않는다.
 * 유일한 호출 경로(`composeInputFromManifest`, 3-3의 `planEngineBubbles`·`composeEngineBubbles`가 거쳐 간다)는 `parseEngineResultManifest`를 통과한 값만 받아 이미 보장한다.
 * 3-3은 `ComposePlan`을 직접 만들지 않았다. 앞으로 다른 곳이(예: 저장된 값, 화면 입력) 직접 만들면 같은 검증을 하는 가드를 먼저 더해야 한다.
 */
export type ComposePlan = {
  /** 옛 id도 받는다(`readArchetypeId`). */
  archetype: ArchetypeId | string;
  /** 없으면 "body-only". */
  continuation?: ContinuationStyle;
  /** 없으면 "other-pose". */
  partner?: PartnerStyle;
  palette: readonly string[];
  /** 다크 테마의 채팅방 배경색. 있으면 말풍선 채움색을 여기서 1.8:1 이상 벌어지게 보정한다. */
  darkChatSurface?: string;
  /** 엔진이 보정까지 끝낸 채움색(`colorIntent.seeds.bubbleMe/bubbleYou`). 그대로 칠한다. */
  fills?: Partial<Record<BubbleSide, string>>;
  /** 엔진이 정한 외곽선 색. `palette[2]`보다 우선한다. */
  outline?: string;
  bubbleBorder?: "tonal" | "none" | "palette";
  poseKind?: PoseKind;
  /** 영어 자세 문장. 있으면 접촉을 문장에서 읽는다(factory 화면과 같다). 계약에는 없다. */
  pose?: string;
  /** 엔진이 계산해 내보낸 접촉(결정 0021). `pose` 문장보다 우선한다. */
  poseContact?: PoseContact;
};

/** Artwork files for a planned set, with their pixel sizes (read them with `readImageSize` in the browser). */
export type PlannedArtwork = {
  /** See ArchetypeOptions.bodyShape. */
  bodyShape?: "square";
  characterSize?: ImageSize;
  /**
   * TODO(partner pose): a later task generates a second pose for the you side. Pass it here and the you side
   * draws it unmirrored; without it the you side is the character mirrored.
   */
  partnerFile?: File;
  partnerSize?: ImageSize;
  /** Continuation prop for `continuation: "small-prop"`; defaults to the character file until a prop is generated. */
  propFile?: File;
  propSize?: ImageSize;
  /** The character is generated (real-mode job): no sample parts, and archetypes that need parts fall back. */
  generated?: boolean;
  /** Which way the character / partner image faces as drawn (from the candidate and partner judgments); unknown keeps the old flips. */
  characterFacing?: Facing;
  partnerFacing?: Facing;
  /**
   * RGBA pixels of the character / partner (read with `fileToRgba`). When the judged facing is missing or "front", the head
   * side is estimated from the opaque mask; the result says which source decided.
   */
  characterMask?: RgbaImage;
  partnerMask?: RgbaImage;
  /** Override the corner-companion placement mode (default: ledge for generated jobs, floating otherwise). */
  placementMode?: PlacementMode;
};

/** The artwork size with a silhouette profile from its mask, so ledge mode can align by the feet. Unchanged without both. */
function withSupport(size: ImageSize | undefined, mask: RgbaImage | undefined): ImageSize | undefined {
  return size && mask && !size.support ? { ...size, support: supportProfileFromMask(mask) } : size;
}

/** Accept opaque CSS hex colors only; normalize shorthand without depending on a browser parser. */
function color(value: string): string | undefined {
  const match = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value.trim());
  if (!match) return undefined;
  const hex = match[1].toLowerCase();
  return `#${hex.length === 3 ? [...hex].map((digit) => digit + digit).join("") : hex}`;
}

function luminance(hex: string): number {
  const channels = [1, 3, 5].map((offset) => {
    const value = parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
}
/** Darker shade of a color with the same hue: each channel scaled down, so a pink fill gets a deeper pink outline. */
export function shade(hex: string, amount: number): string {
  const channels = [1, 3, 5].map(offset => Math.round(parseInt(hex.slice(offset, offset + 2), 16) * (1 - amount)));
  return `#${channels.map(value => value.toString(16).padStart(2, "0")).join("")}`;
}

/** A fill that stays visible without an outline: near-white takes a faint tint of the other side's hue (or a light gray). */
export function visibleFill(fill: string, otherFill: string): string {
  if (luminance(fill) <= 0.9) return fill;
  const mix = (a: string, b: string, t: number) => `#${[1, 3, 5].map(o => Math.round(parseInt(a.slice(o, o + 2), 16) * (1 - t) + parseInt(b.slice(o, o + 2), 16) * t).toString(16).padStart(2, "0")).join("")}`;
  const base = luminance(otherFill) < 0.9 ? mix(fill, otherFill, 0.45) : fill;
  return shade(base, 0.04);
}

/**
 * Outline of one bubble side. tonal: a darker shade of the side's own fill, deep enough to read against it (contrast about 1.5)
 * but never a hard black line; a near-white fill borrows the hue of the other side so the pair stays related. none: no line.
 */
function bubbleOutline(mode: "tonal" | "none" | "palette" | undefined, fill: string, otherFill: string, paletteOutline: string | undefined): { borderColor: string; borderWidth?: number } {
  if (mode === "none") return { borderColor: fill, borderWidth: 0 };
  if (mode === "tonal") {
    const base = luminance(fill) > 0.85 && luminance(otherFill) < 0.85 ? otherFill : fill;
    for (let amount = 0.12; amount <= 0.6; amount += 0.04) {
      const candidate = shade(base, amount);
      if (contrast(candidate, fill) >= 1.5) return { borderColor: candidate };
    }
    return { borderColor: shade(base, 0.6) };
  }
  return { borderColor: paletteOutline && contrast(paletteOutline, fill) >= 3 ? paletteOutline : getBubbleTextColorForFill(fill) };
}
function contrast(a: string, b: string): number {
  const x = luminance(a), y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/**
 * Translate a model plan to editable preset state; the first two valid colors are side fills.
 * Old plans (old archetype ids, no continuation/partner) get the defaults, as `ThemePlan.parse` did in factory-v2.
 */
export function createPlannedConfigs(
  plan: ComposePlan,
  character: File,
  artwork: PlannedArtwork = {},
): { preset: ArchetypeId; configs: Record<BubbleSide, BuilderSideConfig>; notice?: string; poseKind?: PoseKind; placementMode?: PlacementMode; facing: { character: FacingDecision; partner: FacingDecision } } {
  const archetype = readArchetypeId(plan.archetype);
  if (!archetype) throw new Error(`unknown archetype: ${String(plan.archetype)}`);
  const validated = {
    archetype,
    continuation: plan.continuation ?? "body-only",
    partner: plan.partner ?? "other-pose",
    palette: plan.palette,
    bubbleBorder: plan.bubbleBorder,
    poseKind: plan.poseKind,
    contact: plan.poseContact ?? readPoseContact(plan.pose),
  };
  const restriction: { archetype: ArchetypeId; note?: string } = artwork.generated
    ? restrictArchetypeForGenerated(validated.archetype)
    : { archetype: validated.archetype };
  const preset = restriction.archetype;
  const characterFacing = resolveFacing(artwork.characterFacing, artwork.characterMask ? estimateFacingFromMask(artwork.characterMask) : undefined);
  const partnerFacing = resolveFacing(artwork.partnerFacing, artwork.partnerMask ? estimateFacingFromMask(artwork.partnerMask) : undefined);
  // An operator-stated pose kind decides the placement of a generated corner companion (an explicit override still wins).
  const byPose = artwork.generated && preset === "corner-companion" && validated.poseKind ? placementForPoseContact(validated.poseKind, validated.contact) : undefined;
  const fitNotes: string[] = [];
  const configs = createArchetypeConfigs(preset, {
    notes: fitNotes,
    characterSize: withSupport(artwork.characterSize, artwork.characterMask),
    partnerSize: artwork.partnerFile ? withSupport(artwork.partnerSize, artwork.partnerMask) ?? artwork.characterSize : undefined,
    separatePartner: artwork.partnerFile !== undefined,
    propSize: artwork.propFile ? artwork.propSize : artwork.characterSize,
    generated: artwork.generated,
    bodyShape: artwork.bodyShape,
    characterFacing: characterFacing.facing,
    partnerFacing: partnerFacing.facing,
    placementMode: artwork.placementMode ?? byPose?.mode,
    continuation: validated.continuation,
    partner: validated.partner,
  });
  const colors = validated.palette.map(color).filter((value): value is string => value !== undefined);
  const wantsProp = validated.continuation === "small-prop" && preset !== "body-bubble";
  for (const side of ["me", "you"] as const) {
    const config = configs[side];
    const hasCharacter = side === "me" || validated.partner !== "body-only";
    if (hasCharacter) {
      config.decorationFile = side === "you" && artwork.partnerFile ? artwork.partnerFile : character;
      if (wantsProp) config.accentFile = artwork.propFile ?? character;
    }
  }
  const { darkChatSurface, fills = {} } = plan;
  const paletteFill = (side: BubbleSide) => {
    const source = side === "me" ? colors[0] : colors[1] ?? colors[0];
    return source && darkChatSurface ? darkBubbleFill(source, side, darkChatSurface) : source;
  };
  const sideFills = [fills.me ?? paletteFill("me"), fills.you ?? paletteFill("you")] as const;
  for (const [index, side] of (["me", "you"] as const).entries()) {
    const planned = sideFills[index];
    if (!planned) continue;
    const otherFill = sideFills[1 - index] ?? planned;
    // Without an outline a near-white bubble would vanish on a white chat background: give it a faint tint.
    const fill = validated.bubbleBorder === "none" && !fills[side] ? visibleFill(planned, otherFill) : planned;
    configs[side].fill = fill;
    const outline = darkChatSurface && validated.bubbleBorder === "tonal"
      ? { borderColor: darkTonalOutline(fill), borderWidth: undefined }
      : bubbleOutline(validated.bubbleBorder, fill, otherFill, plan.outline ?? colors[2]);
    configs[side].borderColor = outline.borderColor;
    if (outline.borderWidth !== undefined) configs[side].borderWidth = outline.borderWidth;
  }
  for (const side of ["me", "you"] as const) {
    for (const part of configs[side].parts ?? []) {
      if (part.drawn) part.drawn = { ...part.drawn, fill: configs[side].fill, stroke: configs[side].borderColor };
    }
  }
  const notice = [restriction.note, byPose?.notice, ...fitNotes].filter(Boolean).join("; ");
  return { preset, configs, facing: { character: characterFacing, partner: partnerFacing }, ...(notice ? { notice } : {}), ...(byPose ? { poseKind: validated.poseKind, placementMode: artwork.placementMode ?? byPose.mode } : {}) };
}
