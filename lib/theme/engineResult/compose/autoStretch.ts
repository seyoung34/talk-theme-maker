import {
  getBubbleVariantGeometry,
  type BubbleBuilderVariant,
  type BubbleDecorationLayer,
  type BubbleFamilyDesignSpec,
  type BubbleSideDesignSpec,
} from "@/lib/theme/bubbleBuilder";
import { solveStretch, type RgbaImage, type SolveStretchInput, type StretchBlocker, type StretchSolveOk } from "./stretch";

/** What to draw: `all` = normal artwork; the others draw no body (fill and border fully transparent). */
export type ArtworkMode = "all" | "front-only" | "behind-only" | "body-only";

/** The only DOM-facing seam: render one variant's artwork (canvas pixels, no 9-patch border) as RGBA. */
export type ArtworkRenderer = (spec: BubbleFamilyDesignSpec, variant: BubbleBuilderVariant, mode: ArtworkMode) => Promise<RgbaImage>;

export type AutoStretchOk = {
  ok: true;
  spec: BubbleFamilyDesignSpec;
  stretch: { x: number; y: number };
  contentInsets: StretchSolveOk["contentInsets"];
  solve: StretchSolveOk;
};

export type AutoStretchBlocked = {
  ok: false;
  /** The input spec, untouched. */
  spec: BubbleFamilyDesignSpec;
  blockers: StretchBlocker[];
  /** Korean one-liner for the UI. */
  summary: string;
};

export type AutoStretchResult = AutoStretchOk | AutoStretchBlocked;

/**
 * Pure: the mask of decoration pixels that are actually visible.
 * Front layers always are; behind layers only where the body does not cover them (body alpha < 250).
 */
export function buildDecorationMask(layers: { front: RgbaImage; behind: RgbaImage; body: RgbaImage }): RgbaImage {
  const { front, behind, body } = layers;
  const data = new Uint8ClampedArray(front.width * front.height * 4);
  for (let i = 0; i < front.width * front.height; i++) {
    const frontAlpha = front.data[i * 4 + 3]!;
    const behindVisible = body.data[i * 4 + 3]! < 250 ? behind.data[i * 4 + 3]! : 0;
    data[i * 4 + 3] = Math.max(frontAlpha, behindVisible);
  }
  return { width: front.width, height: front.height, data };
}

/** Pure: solve one variant from already-rendered pixels and write the result into a new spec. */
export function solveAutoStretch(args: {
  spec: BubbleFamilyDesignSpec;
  variant: BubbleBuilderVariant;
  artwork: RgbaImage;
  decorationMask: RgbaImage;
  options?: SolveStretchInput["options"];
}): AutoStretchResult {
  const { spec, variant } = args;
  const body = getBubbleVariantGeometry(spec.design, variant).body;
  const result = solveStretch({ image: args.artwork, body, decorationMasks: [args.decorationMask], options: args.options });
  if (!result.ok) return { ok: false, spec, blockers: result.blockers, summary: summarizeBlockers(result.blockers) };
  const design: BubbleSideDesignSpec = {
    ...spec.design,
    variants: {
      ...spec.design.variants,
      [variant]: { ...spec.design.variants?.[variant], stretch: { ...result.stretch }, contentInsets: { ...result.contentInsets } },
    },
  };
  return { ok: true, spec: { ...spec, design }, stretch: result.stretch, contentInsets: result.contentInsets, solve: result };
}

/** Render (via the injected renderer), then solve. */
export async function autoStretchVariant(args: {
  spec: BubbleFamilyDesignSpec;
  variant: BubbleBuilderVariant;
  render: ArtworkRenderer;
  options?: SolveStretchInput["options"];
}): Promise<AutoStretchResult> {
  const { spec, variant, render } = args;
  const [artwork, front, behind, body] = await Promise.all(
    (["all", "front-only", "behind-only", "body-only"] as const).map((mode) => render(spec, variant, mode)),
  );
  return solveAutoStretch({ spec, variant, artwork: artwork!, decorationMask: buildDecorationMask({ front: front!, behind: behind!, body: body! }), options: args.options });
}

/**
 * Spec with the body made invisible and only the wanted layers kept for `variant`.
 * `keep` filters the variant's layers; body-only keeps none. Fill/border are fully transparent, border width 0.
 */
export function specForMode(
  spec: BubbleFamilyDesignSpec,
  variant: BubbleBuilderVariant,
  mode: ArtworkMode,
  layers: readonly BubbleDecorationLayer[],
): BubbleFamilyDesignSpec {
  if (mode === "all") return spec;
  const keep = mode === "body-only" ? [] : layers.filter((l) => (mode === "behind-only" ? l.placement === "behind" : l.placement !== "behind"));
  const design: BubbleSideDesignSpec = {
    ...spec.design,
    variants: { ...spec.design.variants, [variant]: { ...spec.design.variants?.[variant], decorations: keep } },
  };
  if (mode !== "body-only") {
    design.fill = "rgba(0,0,0,0)";
    design.borderColor = "rgba(0,0,0,0)";
    design.borderWidth = 0;
  }
  return { ...spec, design };
}

const reasonKo: Record<string, string> = {
  decoration: "장식이 지나감",
  "non-contiguous": "본체가 끊김",
  "non-uniform": "색이 고르지 않음",
  corner: "둥근 모서리에 걸림",
  transparent: "투명함",
  "span-too-narrow": "안전한 구간이 너무 좁음",
  "content-too-small": "글자 영역이 너무 작아짐",
};

/** Korean summary of solver blockers, e.g. "가로선(행) 막힘: 장식이 지나감 (y 20-70)". */
export function summarizeBlockers(blockers: readonly StretchBlocker[]): string {
  if (blockers.length === 0) return "늘어나는 기준점을 찾지 못했어요. 장식의 크기를 줄이거나 위치를 옮겨 다시 확인해 주세요.";
  const parts = blockers.map((b) => {
    const axis = b.axis === "horizontal" ? "가로선(행)" : "세로선(열)";
    const coord = b.lines === "rows" ? "y" : "x";
    const range = b.ranges[0] ? ` (${coord} ${b.ranges[0][0]}-${b.ranges[b.ranges.length - 1]![1]})` : "";
    return `${axis} 막힘: ${reasonKo[b.reason] ?? b.reason}${range}`;
  });
  return `늘어나는 기준점을 찾지 못했어요. ${parts.join("; ")}. 장식의 크기를 줄이거나 위·아래 또는 좌·우로 옮겨 다시 확인해 주세요.`;
}
