import type { ArchetypeId, BubbleSide, ContinuationStyle, PartnerStyle } from "./types";
import { getBubbleVariantGeometry } from "@/lib/theme/bubbleBuilder";
import {
  defaultSideConfig,
  toDesignSpec,
  type BuilderDecoration,
  type BuilderPart,
  type BuilderSideConfig,
} from "./config";
import { restrictArchetypeForGenerated } from "./generatedArtwork";
import { fitLedge } from "./ledgeFit";
import { contentAspect, drawnSize, ledgeSpec, placeOnLedge, round1, scaleForArea, scaleForHeight, scaleForWidth, wideAspect, type Facing, type ImageSize, type LedgePlacement, type PlacementMode } from "./placement";
import { poseAxes, restsOnTopEdge } from "./poses";

export type { ArchetypeId } from "./types";

/**
 * Starting layouts derived from the reference analysis (docs/design/bubble-reference-findings.md, sections 2.1-2.4).
 * The order is the order shown to the operator; the first entry is the default.
 */
export const archetypePresets = [
  { id: "corner-companion", label: "모서리 동반자", description: "작은 본체의 위쪽 바깥 모서리에 큰 캐릭터를 둡니다. 기본값입니다." },
  { id: "edge-lean", label: "가장자리 기대기", description: "캐릭터가 본체 모서리에 기대고 앞발이 테두리에 걸칩니다." },
  { id: "body-bubble", label: "몸이 곧 말풍선", description: "긴 몸통 본체에 머리와 발·꼬리가 붙습니다." },
  { id: "below-speaker", label: "아래 화자", description: "본체 아래의 캐릭터를 작은 방울로 연결합니다." },
] as const satisfies readonly { id: ArchetypeId; label: string; description: string }[];

export const defaultArchetypeId: ArchetypeId = "corner-companion";

export type ArchetypeOptions = {
  /** Pixel size of the character artwork. Unknown means a square of talktheme's base size. */
  characterSize?: ImageSize;
  /**
   * Pixel size of a separate partner (you-side) artwork.
   * TODO(partner pose): a later task generates a second pose. When this is set the you side draws its own image
   * unmirrored; until then the you side is the same character mirrored.
   */
  partnerSize?: ImageSize;
  /** The you side has its own artwork file, drawn unmirrored even when its size is unknown. */
  separatePartner?: boolean;
  /** Pixel size of the continuation prop artwork (defaults to the character). */
  propSize?: ImageSize;
  continuation?: ContinuationStyle;
  partner?: PartnerStyle;
  /**
   * The character is generated artwork: no hand drawn sample parts. Archetypes that need paws or tails fall back to
   * corner-companion, and thought dots are drawn by code.
   */
  generated?: boolean;
  /**
   * corner-companion only. `ledge`: the character rests on the body's top edge (the lying main pose; default for generated
   * jobs, see `poses.ts`). `floating`: the legacy offset above the corner (default for demo and sample art).
   */
  placementMode?: PlacementMode;
  /** Which way the character image faces as drawn. Known facing flips it toward the body; unknown keeps the old flips. */
  characterFacing?: Facing;
  /** Same for the separate you-side artwork. */
  partnerFacing?: Facing;
  /** `square`: the bubble body is a rectangle with sharp corners whatever the archetype says (pixel-art themes). */
  bodyShape?: "square";
  /** Out-array: placement notices (e.g. a ledge fit that no candidate solved) are pushed here. */
  notes?: string[];
};

type PartKind = "paw" | "tail" | "thought-dots";

/** Pixel sizes of the bundled /samples part images. */
const samplePartSizes: Record<PartKind, ImageSize> = {
  paw: { width: 58, height: 38 },
  tail: { width: 72, height: 66 },
  "thought-dots": { width: 46, height: 46 },
};

type Layout = {
  preset: BuilderSideConfig["preset"];
  /** Fallback for the app's own builder, which ignores bodyWidth/bodyHeight; the nearest 95:80 body. */
  bodyScale: number;
  /** Reference body size in px (@3x); continuation bodies use the same size. */
  bodyWidth: number;
  bodyHeight: number;
  borderWidth: number;
  radiusOfHeight?: number;
  fill?: string;
  borderColor?: string;
  canvasWidth: number;
  canvasHeight: number;
  /** Stretch point for the `me` side, as fractions of the body. `you` is mirrored. */
  stretchBias?: { x: number; y: number };
};

const layouts: Record<ArchetypeId, Layout> = {
  // Reference 70x70 body (findings 2.1), radius 0.45 x height.
  "corner-companion": { preset: "rounded", bodyScale: 0.76, bodyWidth: 70, bodyHeight: 70, borderWidth: 3, radiusOfHeight: 0.45, canvasWidth: 200, canvasHeight: 205 },
  // Body 110x88, inside the reference 96-132 x 80-94.
  "edge-lean": { preset: "rounded", bodyScale: 1.1, bodyWidth: 110, bodyHeight: 88, borderWidth: 3, canvasWidth: 200, canvasHeight: 200, stretchBias: { x: 0.38, y: 0.62 } },
  // Body 150x114, inside the reference 140-176 x 110-120.
  "body-bubble": { preset: "capsule", bodyScale: 1.4, bodyWidth: 150, bodyHeight: 114, borderWidth: 3, fill: "#f6e5dc", borderColor: "#785a56", canvasWidth: 190, canvasHeight: 170, stretchBias: { x: 0.68, y: 0.65 } },
  // Reference 72x68 near-round body.
  "below-speaker": { preset: "capsule", bodyScale: 0.9, bodyWidth: 72, bodyHeight: 68, borderWidth: 3, canvasWidth: 215, canvasHeight: 190 },
};

type Placement = Pick<BuilderSideConfig, "decoration" | "placement"> & { parts: BuilderPart[] };

type PlaceInput = {
  /** +1 for me, -1 for you: the findings give me positive dx, you mirrored. */
  sign: 1 | -1;
  flipX: boolean;
  body: ImageSize;
  character?: ImageSize;
  side: BubbleSide;
  generated: boolean;
  mode: PlacementMode;
  borderWidth: number;
  radius?: number;
  /** Ledge placement already fitted to the stretch solver (see `fitLedge`); computed here when absent. */
  ledge?: LedgePlacement;
  fill: string;
  stroke: string;
};

function part(input: PlaceInput, kind: PartKind, centerX: number, centerY: number, targetHeight: number, placement: "front" | "behind", variants: ("first" | "group")[]): BuilderPart {
  const drawn = input.generated && kind === "thought-dots";
  return {
    id: kind,
    offsetX: round1(centerX),
    offsetY: round1(centerY),
    scale: scaleForHeight(samplePartSizes[kind], targetHeight),
    flipX: input.flipX,
    placement,
    variants,
    ...(drawn ? { drawn: { kind, fill: input.fill, stroke: input.stroke } } : { sourceUrl: `/samples/${kind}.png` }),
  };
}

/**
 * Ledge mode (`placeOnLedge`): the character lies on the body's top edge, in front of the body.
 * Floating mode, 2.1: character 2.2 x body height (width capped at 2.1 x body width) at (+1.24, -1.31) body units (-1.31 keeps the stretch row 12 px clear).
 * A wide character (visible aspect above 1.2, a lying pose) would be width-capped and small, so it is sized by width instead:
 * 2.4 x body width, height capped at 2.2 x body height.
 */
function placeCornerCompanion(input: PlaceInput): Placement {
  const { body, sign } = input;
  if (input.mode === "ledge") {
    const ledge = input.ledge ?? placeOnLedge({ body, borderWidth: input.borderWidth, radius: input.radius, character: input.character, sign, flipX: input.flipX });
    return { decoration: { offsetX: ledge.offsetX, offsetY: ledge.offsetY, scale: ledge.scale, flipX: input.flipX }, placement: "front", parts: [] };
  }
  const wide = input.character !== undefined && contentAspect(input.character) > wideAspect;
  const scale = wide
    ? scaleForWidth(input.character, 2.4 * body.width, 2.2 * body.height)
    : scaleForHeight(input.character, 2.2 * body.height, 2.1 * body.width);
  // A wide character grows outward only: its inner edge stays where the 2.1 x width rule put it (clear of the stretch point).
  const extraX = wide ? Math.max(0, (drawnSize(scale, input.character).width - 2.1 * body.width) / 2) : 0;
  const decoration: BuilderDecoration = {
    offsetX: round1(sign * (1.24 * body.width + extraX)),
    offsetY: round1(-1.31 * body.height),
    scale,
    flipX: input.flipX,
  };
  return { decoration, placement: "front", parts: [] };
}

/** 2.2: character 1.4 x body height, 1.3 x width at (+0.5, -0.77), behind the body; a paw crosses the top corner in front. */
function placeEdgeLean(input: PlaceInput): Placement {
  const { body, sign } = input;
  const scale = scaleForHeight(input.character, 1.4 * body.height, 1.3 * body.width);
  const decoration: BuilderDecoration = {
    offsetX: round1(sign * 0.5 * body.width),
    offsetY: round1(-0.77 * body.height),
    scale,
    flipX: input.flipX,
  };
  // The paw sits in the top 30% x 30% corner on the character's side, straddling the border.
  const paw = part(input, "paw", sign * 0.35 * body.width, -0.4 * body.height, 0.3 * body.height, "front", ["first"]);
  return { decoration, placement: "behind", parts: [paw] };
}

/**
 * 2.3: head 0.6 x body height on the text-start top corner (me left, you right), feet and tail 0.2-0.3 x height at
 * the bottom corners. The same art is kept on continuation bubbles.
 */
function placeBodyBubble(input: PlaceInput): Placement {
  const { body, sign } = input;
  const headHeight = 0.6 * body.height;
  const scale = scaleForHeight(input.character, headHeight, 0.9 * body.width);
  const head = drawnSize(scale, input.character);
  const decoration: BuilderDecoration = {
    offsetX: round1(-sign * (body.width / 2 - 0.3 * head.width)),
    offsetY: round1(-(body.height / 2 + 0.15 * head.height)),
    scale,
    flipX: input.flipX,
  };
  const tailHeight = 0.25 * body.height;
  const tailWidth = (samplePartSizes.tail.width / samplePartSizes.tail.height) * tailHeight;
  const feetHeight = 0.2 * body.height;
  const feetWidth = (samplePartSizes.paw.width / samplePartSizes.paw.height) * feetHeight;
  const tail = part(input, "tail", sign * (body.width / 2 - 0.15 * tailWidth), body.height / 2 - 0.35 * tailHeight, tailHeight, "behind", ["first", "group"]);
  const feet = part(input, "paw", -sign * (body.width / 2 - 0.6 * feetWidth), body.height / 2 - 0.3 * feetHeight, feetHeight, "front", ["first", "group"]);
  return { decoration, placement: "front", parts: [tail, feet] };
}

/** 2.4: character 1.85 x body height at (+1.25, +1.0), joined to the body by a dots part. */
function placeBelowSpeaker(input: PlaceInput): Placement {
  const { body, sign } = input;
  const scale = scaleForHeight(input.character, 1.85 * body.height);
  const decoration: BuilderDecoration = {
    offsetX: round1(sign * 1.25 * body.width),
    offsetY: round1(1.0 * body.height),
    scale,
    flipX: input.flipX,
  };
  const dots = part(input, "thought-dots", sign * 0.65 * body.width, 0.55 * body.height, 0.35 * body.height, "front", ["first"]);
  return { decoration, placement: "front", parts: [dots] };
}

const placers: Record<ArchetypeId, (input: PlaceInput) => Placement> = {
  "corner-companion": placeCornerCompanion,
  "edge-lean": placeEdgeLean,
  "body-bubble": placeBodyBubble,
  "below-speaker": placeBelowSpeaker,
};

/** Continuation prop: 14% of the first character's drawn area, on a lower corner of the (shorter) continuation body. */
function continuationAccent(input: PlaceInput, config: BuilderSideConfig, propSize: ImageSize | undefined, firstScale: number): BuilderDecoration {
  const group = getBubbleVariantGeometry(toDesignSpec(input.side, config).design, "group").body;
  const first = drawnSize(firstScale, input.character);
  const scale = scaleForArea(propSize, 0.14 * first.width * first.height);
  const prop = drawnSize(scale, propSize);
  return {
    offsetX: round1(input.sign * (group.width / 2 - 0.2 * prop.width)),
    offsetY: round1(group.height / 2 - 0.2 * prop.height),
    scale,
    flipX: input.flipX,
  };
}

/**
 * Flip so the character looks toward the body: the me side puts it top-right (look left), the you side top-left (look right).
 * `undefined` when the facing is unknown or frontal, so the caller keeps its old rule.
 */
export function flipForFacing(side: BubbleSide, facing: Facing | undefined): boolean | undefined {
  if (facing !== "left" && facing !== "right") return undefined;
  return facing !== (side === "me" ? "left" : "right");
}

function sideConfig(id: ArchetypeId, side: BubbleSide, options: ArchetypeOptions, minWidth?: number, notes?: string[]): BuilderSideConfig {
  const layout = layouts[id];
  const base = defaultSideConfig(side);
  const sign = side === "me" ? 1 : -1;
  const hasOwnPartnerArt = side === "you" && (options.separatePartner === true || options.partnerSize !== undefined);
  const character = hasOwnPartnerArt ? options.partnerSize : options.characterSize;
  const facing = hasOwnPartnerArt ? options.partnerFacing : options.characterFacing;
  const flipX = flipForFacing(side, facing) ?? (side === "you" && !hasOwnPartnerArt);
  const mode = id === "corner-companion" ? (options.placementMode ?? (options.generated && restsOnTopEdge(poseAxes(id)) ? "ledge" : "floating")) : "floating";
  const sized: BuilderSideConfig = {
    ...base,
    preset: options.bodyShape === "square" ? "square" : layout.preset,
    bodyScale: layout.bodyScale,
    bodyWidth: layout.bodyWidth,
    bodyHeight: layout.bodyHeight,
    borderWidth: layout.borderWidth,
    canvasWidth: layout.canvasWidth,
    canvasHeight: layout.canvasHeight,
    ...(layout.fill ? { fill: layout.fill } : {}),
    ...(layout.borderColor ? { borderColor: layout.borderColor } : {}),
    archetype: id,
  };
  const ledgeRide = mode === "ledge" && id === "corner-companion";
  // A matching width forced by the other side keeps first / continuation bubbles equal across sides.
  if (ledgeRide && minWidth !== undefined && minWidth > layout.bodyWidth) sized.bodyWidth = minWidth;
  let body = getBubbleVariantGeometry(toDesignSpec(side, sized).design, "first").body;
  if (layout.radiusOfHeight) {
    const floatingGenerated = options.generated && options.placementMode === "floating";
    sized.radius = Math.round((floatingGenerated ? 0.5 : layout.radiusOfHeight) * body.height);
  }
  // Ledge mode with a silhouette profile: adapt radius / support / body width (height fixed) / size for the real stretch solver.
  let fitted: LedgePlacement | undefined;
  if (ledgeRide && character?.support) {
    const fit = fitLedge({ body: { width: body.width, height: body.height }, borderWidth: sized.borderWidth, radiusShare: layout.radiusOfHeight, character, sign, flipX });
    sized.radius = fit.radius;
    if (fit.body.width !== body.width) {
      sized.bodyWidth = fit.body.width;
      body = getBubbleVariantGeometry(toDesignSpec(side, sized).design, "first").body;
    }
    fitted = fit.placement;
    if (fit.notice) notes?.push(`${side}: ${fit.notice}`);
  }
  if (mode === "ledge") {
    sized.stretchBias = { x: side === "me" ? ledgeSpec.stretchBias.x : 1 - ledgeSpec.stretchBias.x, y: ledgeSpec.stretchBias.y };
  } else if (layout.stretchBias) {
    sized.stretchBias = { x: side === "me" ? layout.stretchBias.x : 1 - layout.stretchBias.x, y: layout.stretchBias.y };
  }
  const input: PlaceInput = { sign, flipX, body: { width: body.width, height: body.height }, character, side, generated: options.generated === true, mode, borderWidth: sized.borderWidth, radius: layout.radiusOfHeight ? sized.radius : undefined, ledge: fitted, fill: sized.fill, stroke: sized.borderColor };
  const placed = placers[id](input);
  const config: BuilderSideConfig = { ...sized, decoration: placed.decoration, placement: placed.placement, parts: placed.parts };
  const hasAccent = options.continuation === "small-prop" && id !== "body-bubble";
  if (hasAccent) {
    config.accent = continuationAccent(input, config, options.propSize ?? character, placed.decoration.scale);
  }
  if (side === "you" && options.partner === "body-only") {
    // No character on this side: the body stays, everything drawn on it goes.
    delete config.archetype;
    config.parts = [];
  }
  return config;
}

/**
 * Starting layout; supply character and optional continuation prop files in the returned configs.
 * Pass the artwork sizes so scales give the target pixel heights; without them a square image is assumed.
 */
export function createArchetypeConfigs(requested: ArchetypeId, options: ArchetypeOptions = {}): Record<BubbleSide, BuilderSideConfig> {
  const id = options.generated ? restrictArchetypeForGenerated(requested).archetype : requested;
  const notes: string[] = [];
  let configs = { me: sideConfig(id, "me", options, undefined, notes), you: sideConfig(id, "you", options, undefined, notes) };
  // Both sides share one body width (the larger fit); the narrower side is fitted again at that width (a re-fit may widen further).
  for (let round = 0; round < 3 && configs.me.bodyWidth !== configs.you.bodyWidth; round++) {
    const width = Math.max(configs.me.bodyWidth ?? 0, configs.you.bodyWidth ?? 0);
    notes.length = 0;
    configs = { me: sideConfig(id, "me", options, width, notes), you: sideConfig(id, "you", options, width, notes) };
  }
  options.notes?.push(...notes);
  return configs;
}
