import { generateBubbleAsset, getBubbleVariantGeometry, getOpaqueContentBox, type BubbleDecorationLayer, type BubbleFamilyDesignSpec, type GeneratedBubbleDesign } from "@/lib/theme/bubbleBuilder";
import type { BubbleGeometry, ThemePlatform, ThemeResourceRole } from "@/lib/theme/types";
import type { StretchBlocker } from "../stretch";
import { accentLayerId, decorationLayerId, toDesignSpec, type BuilderSideConfig } from "../config";
import { autoStretchVariant } from "../autoStretch";
import { fitVariantCanvases, type DecorationSourceInfo } from "../fitCanvas";
import type { BubbleSide, BubbleVariant } from "../types";
import { validateBubbleGeometry } from "../validateGeometry";
import { createDomArtworkRenderer, drawPartFile } from "./domArtwork";

/**
 * 브라우저 전용. factory-v2 `src/harness/compose/generate.ts`의 복사 이식이다(합치기 3-3).
 * 다른 점: ① `@/contracts`(zod) 대신 `../types`·`@/lib/theme/types`, ② 부품의 `sourceUrl`을 `fetch`하지 않는다 —
 * 원본에는 샘플 부품 PNG(`/samples/*.png`)가 없고 합성은 항상 `generated=true`로 돌려 그 부품을 쓰는 원형이 나오지 않는다.
 * 파일이 없는 부품은 아래 `assetWarnings`에 "Missing … artwork."로 남는다.
 */

export type BubbleBuilderWarning = GeneratedBubbleDesign["warnings"][number];

/** How the canvas and stretch point of one bubble were decided. */
export type BubbleFitInfo = {
  canvasBefore: { width: number; height: number };
  canvasAfter: { width: number; height: number };
  /** `auto` = solver result; `center` = the body-centre default (autoFit off, or the solver was blocked). */
  stretchSource: "auto" | "center";
  blockers?: StretchBlocker[];
  /** Korean summary of `blockers`. */
  blockerSummary?: string;
  clampedBy?: "min-canvas" | "max-canvas" | "mixed";
};

export type GeneratedBubble = {
  role: ThemeResourceRole;
  side: BubbleSide;
  variant: BubbleVariant;
  /** 이 플랫폼의 말풍선 그림. Android는 9-patch 표시 테두리가 붙은 PNG, iOS는 그림만. */
  file: File;
  geometry?: BubbleGeometry;
  /** 렌더러가 낸 원본 에셋. Android의 `markers`·`insets`·`stretch`가 여기 있다. */
  asset: GeneratedBubbleDesign["asset"];
  warnings: BubbleBuilderWarning[];
  geometryErrors: string[];
  /** Warnings about assets required for the selected composition. */
  assetWarnings: string[];
  fit: BubbleFitInfo;
};

export type GeneratedBubbleSet = {
  bubbles: GeneratedBubble[];
  textColor: { me: string; you: string };
  /** Fitted recipes, including variant geometry overrides, for export. */
  recipes: Record<BubbleSide, BubbleFamilyDesignSpec>;
  /** Exact source files keyed by the layer IDs in each recipe. */
  decorationSources: Record<BubbleSide, Record<string, File>>;
};

export type GenerateBubbleSetOptions = {
  /** Fit the canvas to the artwork, then place the stretch point with the solver. Default false. */
  autoFit?: boolean;
};

const sides: BubbleSide[] = ["me", "you"];
const variants: BubbleVariant[] = ["first", "group"];

export function bubbleRole(side: BubbleSide, variant: BubbleVariant): ThemeResourceRole {
  return `bubble_${side}_${variant === "first" ? 1 : 2}` as ThemeResourceRole;
}

/** Layers each variant actually draws: `first` the main decorations, `group` only the accent (if any). */
function layersFor(spec: BubbleFamilyDesignSpec, variant: BubbleVariant): BubbleDecorationLayer[] {
  const override = spec.design.variants?.[variant]?.decorations;
  if (override) return override;
  return variant === "first" ? (spec.design.decorations ?? []) : [];
}

async function filesFor(side: BubbleSide, config: BuilderSideConfig): Promise<Record<string, File>> {
  const files: Record<string, File> = {};
  if (config.decorationFile) files[decorationLayerId(side)] = config.decorationFile;
  if (config.accentFile) files[accentLayerId(side)] = config.accentFile;
  for (const part of config.parts ?? []) {
    let file = part.file;
    if (!file && part.drawn) file = await drawPartFile(part.id, part.drawn);
    if (file) files[`builder-part-${side}-${part.id}`] = file;
  }
  return files;
}

async function readSourceInfo(files: Record<string, File>): Promise<Record<string, DecorationSourceInfo>> {
  const out: Record<string, DecorationSourceInfo> = {};
  await Promise.all(
    Object.entries(files).map(async ([id, file]) => {
      const bitmap = await createImageBitmap(file);
      try {
        out[id] = { width: bitmap.width, height: bitmap.height, content: getOpaqueContentBox(bitmap, bitmap.width, bitmap.height) };
      } finally {
        bitmap.close();
      }
    }),
  );
  return out;
}

type SidePlan = {
  spec: BubbleFamilyDesignSpec;
  files: Record<string, File>;
  fit: Record<BubbleVariant, BubbleFitInfo>;
};

async function planSide(side: BubbleSide, config: BuilderSideConfig, autoFit: boolean): Promise<SidePlan> {
  const base = toDesignSpec(side, config);
  const files = await filesFor(side, config);
  const canvas = { width: base.design.canvasWidth ?? 0, height: base.design.canvasHeight ?? 0 };
  const centered = (c: { width: number; height: number }): BubbleFitInfo => ({ canvasBefore: c, canvasAfter: c, stretchSource: "center" });
  if (!autoFit) return { spec: base, files, fit: { first: centered(canvas), group: centered(canvas) } };

  const fitted = fitVariantCanvases({
    spec: base,
    layers: { first: layersFor(base, "first"), group: layersFor(base, "group") },
    sources: await readSourceInfo(files),
  });
  let spec = base;
  for (const variant of variants) spec = { ...spec, design: { ...spec.design, variants: { ...spec.design.variants, [variant]: fitted[variant].spec.design.variants![variant] } } };
  const fit = {} as Record<BubbleVariant, BubbleFitInfo>;
  for (const variant of variants) {
    const filesForVariant = Object.fromEntries(layersFor(spec, variant).flatMap((l) => (files[l.id] ? [[l.id, files[l.id]]] : [])));
    const solved = await autoStretchVariant({ spec, variant, render: createDomArtworkRenderer(filesForVariant, layersFor) });
    const info: BubbleFitInfo = { canvasBefore: fitted[variant].before, canvasAfter: fitted[variant].after, stretchSource: solved.ok ? "auto" : "center" };
    if (fitted[variant].clampedBy) info.clampedBy = fitted[variant].clampedBy;
    if (solved.ok) spec = solved.spec;
    else {
      info.blockers = solved.blockers;
      info.blockerSummary = solved.summary;
    }
    fit[variant] = info;
  }
  return { spec, files, fit };
}

/**
 * Four bubbles through the bubble builder's generator. Main decorations go on `first`; an optional accent goes on `group`.
 * With `options.autoFit` the canvas is fitted to the artwork and the stretch point is chosen by the solver.
 */
export async function generateBubbleSet(
  configs: Record<BubbleSide, BuilderSideConfig>,
  platform: ThemePlatform,
  options: GenerateBubbleSetOptions = {},
): Promise<GeneratedBubbleSet> {
  const autoFit = options.autoFit ?? false;
  const plans = Object.fromEntries(
    await Promise.all(sides.map(async (side) => [side, await planSide(side, configs[side], autoFit)] as const)),
  ) as Record<BubbleSide, SidePlan>;
  const bubbles = await Promise.all(
    sides.flatMap((side) =>
      variants.map(async (variant): Promise<GeneratedBubble> => {
        const { spec, files, fit } = plans[side];
        const ids = new Set(layersFor(spec, variant).map((l) => l.id));
        const decorationFiles = Object.fromEntries(Object.entries(files).filter(([id]) => ids.has(id)));
        const { asset, warnings } = await generateBubbleAsset({
          spec,
          platform,
          variant,
          decorationFiles: Object.keys(decorationFiles).length > 0 ? decorationFiles : undefined,
        });
        const canvas = getBubbleVariantGeometry(spec.design, variant).canvas;
        const geometryErrors = asset.geometry ? validateBubbleGeometry(asset.geometry, canvas.width, canvas.height) : ["Geometry is missing."];
        const assetWarnings: string[] = [];
        if (variant === "first" && configs[side].archetype && !configs[side].decorationFile) assetWarnings.push("Character artwork is missing.");
        for (const part of configs[side].parts ?? []) if (part.variants.includes(variant) && !files[`builder-part-${side}-${part.id}`]) assetWarnings.push(`Missing ${part.id} artwork.`);
        if (configs[side].archetype === "body-bubble" && !autoFit) assetWarnings.push("Body caps require automatic stretch validation.");
        if (configs[side].archetype === "body-bubble" && (fit[variant].blockers?.length || fit[variant].clampedBy === "max-canvas")) assetWarnings.push("Body caps are unsuitable for safe stretching; adjust them or use different artwork.");
        return { role: bubbleRole(side, variant), side, variant, file: asset.file, geometry: asset.geometry, asset, warnings, geometryErrors, assetWarnings, fit: fit[variant] };
      }),
    ),
  );
  return {
    bubbles,
    recipes: { me: plans.me.spec, you: plans.you.spec },
    decorationSources: { me: plans.me.files, you: plans.you.files },
    textColor: { me: toDesignSpec("me", configs.me).design.textColor, you: toDesignSpec("you", configs.you).design.textColor },
  };
}
