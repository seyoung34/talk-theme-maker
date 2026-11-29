/**
 * 헤드리스 브라우저에서 돌리는 페이지 코드(`scripts/verify-compose-browser.mjs`가 esbuild로 묶어 넣는다). 앱 번들에는 들어가지 않는다.
 * `window.__compose`에 합성 모듈의 DOM 의존 함수를 노출한다. 파일은 base64로 받는다.
 */
import type { EngineResultManifest } from "@/lib/theme/engineResult/manifest";
import type { BuilderSideConfig } from "@/lib/theme/engineResult/compose/config";
import { composeEngineBubbles, defaultComposeDomAdapter, type ComposeDomAdapter } from "@/lib/theme/engineResult/compose/dom/composeEngineBubbles";
import { fileToRgba } from "@/lib/theme/engineResult/compose/dom/domArtwork";
import { generateBubbleSet } from "@/lib/theme/engineResult/compose/dom/generate";
import { readImageSize } from "@/lib/theme/engineResult/compose/dom/imageSize";
import type { ImageSize } from "@/lib/theme/engineResult/compose/placement";
import { base64ToFile, reviveConfig, summarizeSet } from "./summarize";

type Files = Record<string, string>;

const api = {
  /** 브라우저가 잰 크기와 불투명 상자. */
  async measure(base64: string): Promise<ImageSize> {
    return readImageSize(base64ToFile("image.png", base64));
  },

  /** 골든 설정에서 곧바로 `generateBubbleSet`(autoFit)을 돌린다. 합성 DOM 접착만 본다. */
  async glue(configs: Record<"me" | "you", Record<string, unknown>>, files: Files, platform: "ios" | "android") {
    const real = Object.fromEntries(Object.entries(files).map(([name, data]) => [name, base64ToFile(name, data)]));
    const revived = { me: reviveConfig(configs.me, real), you: reviveConfig(configs.you, real) } as unknown as Record<"me" | "you", BuilderSideConfig>;
    return summarizeSet(await generateBubbleSet(revived, platform, { autoFit: true }));
  },

  /**
   * 매니페스트부터 `composeEngineBubbles` 전체. `sizes`를 주면 이미지 크기(불투명 상자)를 그 값으로 덮어쓴다
   * (골든은 Node에서 잰 값을 입력으로 고정했기 때문에, 브라우저에서 잰 값과 분리해서 본다).
   */
  async pipeline(manifest: EngineResultManifest, files: Files, sizes?: Record<string, ImageSize>) {
    const dom: ComposeDomAdapter = sizes
      ? {
          ...defaultComposeDomAdapter,
          async readArtwork(blob, name) {
            const size = sizes[name];
            if (!size) throw new Error(`no size for ${name}`);
            return { file: new File([blob], name, { type: blob.type || "image/png" }), size, mask: await fileToRgba(blob) };
          },
        }
      : defaultComposeDomAdapter;
    const result = await composeEngineBubbles(
      manifest,
      async (path) => {
        const data = files[path.split("/").pop()!];
        return data ? base64ToFile(path, data) : undefined;
      },
      { dom },
    );
    if (!result.ok) return { ok: false as const, issues: result.issues, diagnostics: result.diagnostics };
    const platforms: Record<string, Awaited<ReturnType<typeof summarizeSet>>> = {};
    for (const [platform, set] of Object.entries(result.platforms)) platforms[platform] = await summarizeSet(set!);
    return { ok: true as const, planned: result.planned, diagnostics: result.diagnostics, platforms };
  },
};

(window as unknown as { __compose: typeof api }).__compose = api;
