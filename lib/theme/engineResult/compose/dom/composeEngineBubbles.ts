import type { ThemePlatform } from "@/lib/theme/types";
import type { EngineResultManifest } from "../../manifest";
import { planEngineBubbles, type ComposeDiagnostic, type LoadedArtwork, type PlannedBubbles } from "../planEngineBubbles";
import type { BubbleSide } from "../types";
import { fileToRgba } from "./domArtwork";
import { generateBubbleSet, type GeneratedBubbleSet } from "./generate";
import { readImageSize } from "./imageSize";

/**
 * 엔진 결과 매니페스트 → 말풍선 4종 합성(합치기 3-3). **브라우저 전용**(canvas, `createImageBitmap`)이라 서버·Workers·빌더 번들에
 * 들어가면 안 된다. 호출하는 곳은 아직 없다. 합성 결과를 `UserTemplateRecord` 초안에 넣는 일은 `../draftPatch.ts`가 한다.
 *
 * 흐름: 이미지 읽기(`loadFile`) → 크기·마스크 → `planEngineBubbles`(순수) → 플랫폼마다 `generateBubbleSet(autoFit)` → 검사.
 * 검사는 factory-v2 `prepareUpload.checkedBubble`이 업로드 전에 던지던 것과 같다: 영역 오류, 안전한 늘림점을 못 찾음, 장식이 캔버스를 벗어남,
 * 필요한 장식 없음, 플랫폼 사이 레시피·영역 불일치. 하나라도 걸리면 `ok:false`다(부분 결과를 내지 않는다).
 */

/** 에셋 경로(매니페스트 `bubbles.characterPath`/`partnerPath`) → 바이트. 없으면 `undefined`. */
export type EngineImageLoader = (path: string) => Promise<Blob | undefined>;

/** 테스트가 가짜 캔버스 없이 흐름을 볼 수 있도록 바꿀 수 있는 DOM 접점. 기본값이 실제 브라우저 구현이다. */
export type ComposeDomAdapter = {
  readArtwork: (blob: Blob, name: string) => Promise<LoadedArtwork>;
  generateBubbleSet: typeof generateBubbleSet;
};

export type ComposeEngineBubblesOptions = {
  /** 합성할 플랫폼. 기본은 둘 다(원본 슬롯이 플랫폼마다 따로라서). */
  platforms?: readonly ThemePlatform[];
  dom?: ComposeDomAdapter;
};

export type ComposedPlatformBubbles = GeneratedBubbleSet & { platform: ThemePlatform };

export type ComposeEngineBubblesResult =
  | {
      ok: true;
      /** 합성 시작 설정(원형, 알림, 배치 모드, 방향 판정). */
      planned: Pick<PlannedBubbles, "preset" | "notice" | "poseKind" | "placementMode" | "facing">;
      platforms: Partial<Record<ThemePlatform, ComposedPlatformBubbles>>;
      diagnostics: ComposeDiagnostic[];
    }
  | { ok: false; issues: string[]; diagnostics: ComposeDiagnostic[] };

const allPlatforms: readonly ThemePlatform[] = ["ios", "android"];

export const defaultComposeDomAdapter: ComposeDomAdapter = {
  async readArtwork(blob, name) {
    const [size, mask] = await Promise.all([readImageSize(blob), fileToRgba(blob)]);
    return { file: new File([blob], name, { type: blob.type || "image/png" }), size, mask };
  },
  generateBubbleSet,
};

function baseName(path: string): string {
  return path.split("/").pop() || path;
}

async function load(loadFile: EngineImageLoader, dom: ComposeDomAdapter, path: string): Promise<LoadedArtwork | undefined> {
  const blob = await loadFile(path);
  return blob ? dom.readArtwork(blob, baseName(path)) : undefined;
}

const comparable = (spec: unknown) => JSON.stringify(spec, (key, value) => (key === "createdAt" || key === "updatedAt" ? 0 : value));

/** factory-v2 `prepareUpload.checkedBubble`와 플랫폼 간 비교. 걸린 것을 한국어 문장으로 돌려준다. */
export function checkComposedBubbles(sets: Partial<Record<ThemePlatform, GeneratedBubbleSet>>): string[] {
  const issues: string[] = [];
  const label = (platform: ThemePlatform) => (platform === "ios" ? "iOS" : "Android");
  for (const platform of allPlatforms) {
    const set = sets[platform];
    if (!set) continue;
    for (const bubble of set.bubbles) {
      const where = `${label(platform)} ${bubble.role}`;
      if (!bubble.geometry || bubble.geometryErrors.length) issues.push(`${where}: 말풍선 영역을 확인해 주세요. ${bubble.geometryErrors.join(" ")}`.trim());
      else if (bubble.fit.blockers?.length || bubble.fit.stretchSource !== "auto") issues.push(`${where}: 안전한 확장점을 찾지 못했습니다. ${bubble.fit.blockerSummary ?? ""}`.trim());
      else if (bubble.fit.clampedBy === "max-canvas" || bubble.fit.clampedBy === "mixed") issues.push(`${where}: 장식이 캔버스를 벗어납니다.`);
      else if (bubble.assetWarnings.length) issues.push(`${where}: 필요한 장식이나 안전한 배치를 확인해 주세요. ${bubble.assetWarnings.join(" ")}`);
      if (bubble.file.type !== "image/png" || !bubble.file.size) issues.push(`${where}: 말풍선 PNG를 생성하지 못했습니다.`);
    }
  }
  const [a, b] = [sets.ios, sets.android];
  if (a && b) {
    for (const side of ["me", "you"] as BubbleSide[]) {
      if (comparable(a.recipes[side]) !== comparable(b.recipes[side])) issues.push(`${side === "me" ? "내" : "상대"} 말풍선: 플랫폼별 레시피가 다릅니다. 다시 시도해 주세요.`);
    }
    for (const bubble of a.bubbles) {
      const other = b.bubbles.find((item) => item.role === bubble.role);
      if (!other || JSON.stringify(bubble.geometry) !== JSON.stringify(other.geometry)) issues.push(`${bubble.role}: 플랫폼별 영역이 다릅니다. 다시 시도해 주세요.`);
    }
  }
  return issues;
}

export async function composeEngineBubbles(
  manifest: EngineResultManifest,
  loadFile: EngineImageLoader,
  options: ComposeEngineBubblesOptions = {},
): Promise<ComposeEngineBubblesResult> {
  const dom = options.dom ?? defaultComposeDomAdapter;
  const platforms = options.platforms ?? allPlatforms;
  const { characterPath, partnerPath } = manifest.bubbles;
  if (manifest.bubbles.mode !== "separated" || !characterPath) return { ok: false, issues: ["분리형 결과가 아니어서 합성하지 않습니다."], diagnostics: [] };

  let character: LoadedArtwork | undefined;
  let partner: LoadedArtwork | undefined;
  try {
    [character, partner] = await Promise.all([load(loadFile, dom, characterPath), partnerPath ? load(loadFile, dom, partnerPath) : undefined]);
  } catch (cause) {
    return { ok: false, issues: [`이미지를 읽지 못했습니다: ${cause instanceof Error ? cause.message : String(cause)}`], diagnostics: [] };
  }
  if (!character) return { ok: false, issues: [`캐릭터 이미지(${characterPath})가 없습니다.`], diagnostics: [] };

  const plan = planEngineBubbles(manifest, { character, ...(partner ? { partner } : {}) });
  if (!plan.ok) return plan;

  let generated: ComposedPlatformBubbles[];
  try {
    generated = await Promise.all(
      platforms.map(async (platform) => ({ platform, ...(await dom.generateBubbleSet(plan.planned.configs, platform, { autoFit: true })) })),
    );
  } catch (cause) {
    return { ok: false, issues: [`말풍선을 만들지 못했습니다: ${cause instanceof Error ? cause.message : String(cause)}`], diagnostics: plan.diagnostics };
  }
  const byPlatform = Object.fromEntries(generated.map((item) => [item.platform, item])) as Partial<Record<ThemePlatform, ComposedPlatformBubbles>>;
  const issues = checkComposedBubbles(byPlatform);
  if (issues.length) return { ok: false, issues, diagnostics: plan.diagnostics };

  const { preset, notice, poseKind, placementMode, facing } = plan.planned;
  return {
    ok: true,
    planned: { preset, facing, ...(notice ? { notice } : {}), ...(poseKind ? { poseKind } : {}), ...(placementMode ? { placementMode } : {}) },
    platforms: byPlatform,
    diagnostics: plan.diagnostics,
  };
}
