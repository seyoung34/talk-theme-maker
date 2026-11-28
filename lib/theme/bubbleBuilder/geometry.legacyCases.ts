import type { BubbleBuilderVariant, BubbleShapePreset, BubbleSideDesignSpec } from "@/lib/theme/bubbleBuilder/types";

/**
 * v2-ext 이전(원본) geometry가 내던 값을 고정하기 위한 입력 모음. 테스트 전용이다.
 * 새 필드(`bodyWidth`/`bodyHeight`/`variants`)는 하나도 넣지 않는다.
 * 기대값은 `geometry.legacy-golden.json`이며, v2-ext를 얹기 전 코드에서 뽑았다.
 */
export const legacyGeometryVariants: BubbleBuilderVariant[] = ["first", "group"];

export const legacyGeometryCases: Array<{ name: string; design: BubbleSideDesignSpec }> = (() => {
  const base = { side: "me", radius: 24, fill: "#FFE27A", borderColor: "#334155", borderWidth: 3, textColor: "#111111", syncTextColorOnApply: false } as const;
  const presets: BubbleShapePreset[] = ["square", "rounded", "capsule", "circle"];
  return [
    ...presets.map((preset) => ({ name: `${preset} defaults`, design: { ...base, preset } as BubbleSideDesignSpec })),
    { name: "you side", design: { ...base, side: "you", preset: "rounded" } as BubbleSideDesignSpec },
    { name: "bodyScale 0.7", design: { ...base, preset: "rounded", bodyScale: 0.7 } as BubbleSideDesignSpec },
    { name: "bodyScale 1.4", design: { ...base, preset: "rounded", bodyScale: 1.4 } as BubbleSideDesignSpec },
    { name: "bodyScale out of range", design: { ...base, preset: "capsule", bodyScale: 9 } as BubbleSideDesignSpec },
    { name: "canvas px", design: { ...base, preset: "rounded", canvasWidth: 210, canvasHeight: 190 } as BubbleSideDesignSpec },
    { name: "canvas px clamped small", design: { ...base, preset: "rounded", canvasWidth: 40, canvasHeight: 10 } as BubbleSideDesignSpec },
    { name: "canvas px clamped large", design: { ...base, preset: "rounded", canvasWidth: 900, canvasHeight: 900 } as BubbleSideDesignSpec },
    { name: "legacy canvasScale", design: { ...base, preset: "rounded", canvasScale: 1.2 } as BubbleSideDesignSpec },
    { name: "legacy canvasScaleX/Y", design: { ...base, preset: "square", canvasScaleX: 1.3, canvasScaleY: 0.8 } as BubbleSideDesignSpec },
    { name: "body offset", design: { ...base, preset: "rounded", bodyOffsetX: 12.4, bodyOffsetY: -9 } as BubbleSideDesignSpec },
    { name: "body offset clamped", design: { ...base, preset: "rounded", bodyOffsetX: 999, bodyOffsetY: -999 } as BubbleSideDesignSpec },
    { name: "scale + canvas + offset", design: { ...base, preset: "capsule", bodyScale: 0.9, canvasWidth: 260, canvasHeight: 220, bodyOffsetX: -20, bodyOffsetY: 15 } as BubbleSideDesignSpec },
  ];
})();
