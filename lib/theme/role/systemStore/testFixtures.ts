import { roleToSlot, type CanonicalRole } from "@/lib/theme/role/registry";
import type { SystemVariantRow } from "@/lib/theme/role/systemStore/classify";
import type { BubbleGeometry, Insets, Markers, StretchPoint, ThemePlatform } from "@/lib/theme/types";

/** 합성 시스템 템플릿 행을 만드는 테스트 도구. 실제 데이터는 쓰지 않는다. 슬롯 ID는 매니페스트에서 role로 찾는다. */

export const slotIdOf = (role: string, platform: ThemePlatform) => {
  const slot = roleToSlot(role as CanonicalRole, platform);
  if (!slot) throw new Error(`no ${platform} slot for ${role}`);
  return slot.id;
};

export type ImageSpec = {
  /** 업로드 id의 `:upload:` 뒤 부분. 접두는 그 플랫폼 슬롯 ID다(실제 저장 형태). */
  n: string;
  storagePath?: string;
  catalog?: { assetId: string; revision?: number; variantKey?: string };
  size?: number | { width: number; height: number };
  /** `true`면 선택 id를 이 업로드로 둔다. */
  select?: boolean;
};

export type RowSpec = {
  id?: string;
  bundleId?: string;
  /** 플랫폼 role 이름 → 색. */
  colors?: Record<string, string>;
  /** 플랫폼 role 이름 → 후보 선택 id. `"base"`이면 `<슬롯ID>:base`. */
  selections?: Record<string, string>;
  images?: Record<string, ImageSpec[]>;
  geometry?: Record<string, BubbleGeometry>;
  markers?: Record<string, Markers>;
  insets?: Record<string, Insets>;
  stretch?: Record<string, StretchPoint>;
  flipX?: Record<string, boolean>;
  designs?: Record<string, unknown>;
  /** 슬롯 키 그대로 덮어쓰는 raw 값(레거시 슬롯 키·알 수 없는 슬롯 테스트용). */
  raw?: Partial<Pick<SystemVariantRow, "colors" | "candidate_selections" | "bubble_edits" | "upload_refs">>;
};

const bySlot = <T,>(platform: ThemePlatform, map: Record<string, T> | undefined) =>
  Object.fromEntries(Object.entries(map ?? {}).map(([role, value]) => [slotIdOf(role, platform), value]));

export function imageEntry(slotId: string, spec: ImageSpec) {
  const size = spec.size;
  return {
    id: `${slotId}:upload:${spec.n}`,
    fileName: `${spec.n}.png`,
    mimeType: "image/png",
    size: 10,
    ...(spec.storagePath !== undefined ? { storagePath: spec.storagePath } : {}),
    ...(spec.catalog ? { catalog: { kind: "catalog" as const, assetId: spec.catalog.assetId, revision: spec.catalog.revision ?? 1, variantKey: spec.catalog.variantKey ?? "orig" } } : {}),
    ...(size !== undefined
      ? {
          catalogMetadata: {
            fileName: `${spec.n}.png`,
            mimeType: "image/png",
            size: 10,
            sourceScale: 1 as const,
            pngSignatureVerified: true,
            ...(typeof size === "number" ? { width: size, height: size } : size),
          },
        }
      : {}),
  };
}

export function makeRow(platform: ThemePlatform, spec: RowSpec = {}): SystemVariantRow {
  const bundleId = spec.bundleId ?? "bundle-1";
  const uploadRefs: Record<string, unknown[]> = {};
  const selections: Record<string, string> = {};
  for (const [role, images] of Object.entries(spec.images ?? {})) {
    const slot = slotIdOf(role, platform);
    uploadRefs[slot] = images.map((image) => imageEntry(slot, image));
    const selected = images.find((image) => image.select !== false);
    if (selected) selections[slot] = `${slot}:upload:${selected.n}`;
  }
  for (const [role, value] of Object.entries(spec.selections ?? {})) {
    const slot = slotIdOf(role, platform);
    selections[slot] = value === "base" ? `${slot}:base` : value;
  }
  return {
    id: spec.id ?? `${bundleId}-${platform}`,
    bundle_id: bundleId,
    platform,
    base_template_id: "basic",
    colors: spec.raw?.colors ?? bySlot(platform, spec.colors),
    candidate_selections: spec.raw?.candidate_selections ?? selections,
    bubble_edits: spec.raw?.bubble_edits ?? {
      geometry: bySlot(platform, spec.geometry),
      markers: bySlot(platform, spec.markers),
      insets: bySlot(platform, spec.insets),
      stretch: bySlot(platform, spec.stretch),
      flipX: bySlot(platform, spec.flipX),
      designs: spec.designs ?? {},
    },
    upload_refs: spec.raw?.upload_refs ?? uploadRefs,
  };
}

/** 객체를 깊게 얼린다. 분류기가 입력을 바꾸려 하면 TypeError(엄격 모드 ESM)가 난다. */
export function deepFreeze<T>(value: T): T {
  if (typeof value === "object" && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) deepFreeze(child);
  }
  return value;
}

export const bundleOf = (id = "bundle-1", title = "합성 템플릿") => ({ id, title, status: "published", visibility: "public" });

export const squareGeometry: BubbleGeometry = { stretch: { x: 10, y: 10 }, contentInsets: { top: 4, right: 4, bottom: 4, left: 4 } };
