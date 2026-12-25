import { describe, expect, it } from "vitest";
import { createEmptyThemeDraft, type ThemeDraft } from "@/lib/theme/project/draft";
import { roleToSlot, type CanonicalRole } from "@/lib/theme/role/registry";
import { mergeSystemVariantViews } from "@/lib/theme/role/systemVariantMerge";
import type { BubbleGeometry, ThemePlatform } from "@/lib/theme/types";

/**
 * 원격 이미지·말풍선 합침 규칙(role 모델 3a 후속): 같은 에셋, 큰 정사각 우선, 크기 모름, 말풍선 geometry는 그림이 같거나 크기가 같을 때만.
 * 활성 variant가 항상 정본이고, 버려진 반대 값은 `conflicts`에 남는다.
 */
const slotId = (role: CanonicalRole, platform: ThemePlatform) => roleToSlot(role, platform)!.id;
const geometry: BubbleGeometry = { stretch: { x: 20, y: 10 }, contentInsets: { top: 5, right: 8, bottom: 6, left: 9 } };
const otherGeometry: BubbleGeometry = { stretch: { x: 7, y: 8 }, contentInsets: { top: 1, right: 2, bottom: 3, left: 4 } };

type RefSpec = { id: string; storagePath?: string; catalog?: { assetId: string; revision: number; variantKey: string }; size?: number | { width: number; height: number } };
const ref = ({ id, storagePath, catalog, size }: RefSpec) => ({
  id,
  fileName: `${id}.png`,
  mimeType: "image/png",
  size: 1,
  storagePath,
  catalog,
  catalogMetadata: size === undefined ? undefined : { fileName: `${id}.png`, mimeType: "image/png", size: 1, sourceScale: 1, pngSignatureVerified: true, ...(typeof size === "number" ? { width: size, height: size } : size) },
});

function viewOf(build: (draft: ThemeDraft) => void): ThemeDraft {
  const draft = createEmptyThemeDraft();
  build(draft);
  return draft;
}

const withRef = (platform: ThemePlatform, role: CanonicalRole, spec: RefSpec, build: (d: ThemeDraft) => void = () => undefined) => ({
  platform,
  view: viewOf((d) => {
    d.remoteUploadRefs[slotId(role, platform)] = [ref(spec)] as never;
    d.candidateSelections[slotId(role, platform)] = spec.id;
    build(d);
  }),
});

const bubbleView = (platform: ThemePlatform, spec: RefSpec | undefined, geometryValue?: BubbleGeometry, flip = false) => ({
  platform,
  view: viewOf((d) => {
    const id = slotId("bubble_me_1", platform);
    if (spec) {
      d.remoteUploadRefs[id] = [ref(spec)] as never;
      d.candidateSelections[id] = spec.id;
    }
    if (geometryValue) d.bubbleGeometry[id] = geometryValue;
    if (flip) d.bubbleFlipX[id] = true;
  }),
});

type Side = { platform: ThemePlatform; view: ThemeDraft };
const merge = (active: Side, other: Side) => mergeSystemVariantViews({ templateId: "basic", active, other });

describe("mergeSystemVariantViews: 이미지 — 같은 에셋·큰 정사각 우선·크기 모름", () => {
  const role = "chat_background" as const;

  it("catalog 좌표가 같으면 같은 에셋이라 충돌도 크기 처리도 없다", () => {
    const catalog = { assetId: "asset-1", revision: 2, variantKey: "v" };
    const merged = merge(withRef("android", role, { id: "a", catalog, size: 100 }), withRef("ios", role, { id: "i", catalog, size: 100 }));
    expect(merged.conflicts).toEqual([]);
    expect(merged.needsResize).toEqual([]);
    expect(merged.roleDraft.remoteUploadRefs[role]?.[0]?.id).toBe("a");
  });

  it("catalog 좌표의 revision이 다르면 다른 에셋이다", () => {
    const merged = merge(
      withRef("android", role, { id: "a", catalog: { assetId: "asset-1", revision: 1, variantKey: "v" } }),
      withRef("ios", role, { id: "i", catalog: { assetId: "asset-1", revision: 2, variantKey: "v" } }),
    );
    expect(merged.conflicts).toEqual([{ role, bucket: "remoteUploadRefs", otherPlatform: "ios", reason: "unresolved-size" }]);
  });

  it("storagePath가 같아도 같은 에셋이다", () => {
    const merged = merge(withRef("android", role, { id: "a", storagePath: "system-templates/x.png" }), withRef("ios", role, { id: "i", storagePath: "system-templates/x.png" }));
    expect(merged.conflicts).toEqual([]);
  });

  it("variant마다 따로 저장된 같은 파일은 경로와 catalog 에셋 id가 달라도 같은 그림이다", () => {
    const copy = (platform: ThemePlatform, id: string, change: object = {}) => {
      const side = withRef(platform, role, { id, storagePath: `system-templates/${platform}/${id}.png`, catalog: { assetId: `template:${id}`, revision: 1, variantKey: "canonical" }, size: { width: 1080, height: 2340 } });
      Object.assign(side.view.remoteUploadRefs[slotId(role, platform)]![0]!, { fileName: "background.png", size: 48_213 }, change);
      return side;
    };
    const merged = merge(copy("android", "a"), copy("ios", "i"));
    expect(merged.conflicts).toEqual([]);
    expect(merged.needsResize).toEqual([]);
    expect(merged.roleDraft.remoteUploadRefs[role]?.map((entry) => entry.id)).toEqual(["a"]);

    // 이름만 같고 바이트 수가 다르거나, 한쪽만 잘라 쓴 그림은 다른 그림이다.
    for (const change of [{ size: 48_214 }, { imageEdit: { originalName: "o.png", originalSize: 9, editedAt: 1, state: {} } }]) {
      expect(merge(copy("android", "a"), copy("ios", "i", change)).conflicts).toHaveLength(1);
    }
  });

  it("둘 다 정사각이고 반대 쪽이 크면 반대 이미지가 정본이다(업로드·선택까지 한 단위) + needsResize", () => {
    const file = new File(["x"], "i.png", { type: "image/png" });
    const merged = merge(
      withRef("android", role, { id: "a", storagePath: "a.png", size: 144 }),
      withRef("ios", role, { id: "i", storagePath: "i.png", size: 162 }, (d) => { d.uploads[slotId(role, "ios")] = [{ id: "i", file }]; }),
    );
    expect(merged.roleDraft.remoteUploadRefs[role]?.[0]?.id).toBe("i");
    expect(merged.roleDraft.uploads[role]?.[0]?.file).toBe(file);
    expect(merged.roleDraft.selections[role]).toBe("i");
    expect(merged.needsResize).toEqual([{ role, canonical: { platform: "ios", width: 162, height: 162 }, target: { platform: "android", width: 144, height: 144 } }]);
    expect(merged.conflicts).toEqual([]);
    expect(merged.view.remoteUploadRefs[slotId(role, "android")]?.[0]?.id).toBe("i");
  });

  it("활성이 더 크면 활성 이미지가 정본이고 needsResize는 반대 방향이다", () => {
    const merged = merge(withRef("android", role, { id: "a", storagePath: "a.png", size: 162 }), withRef("ios", role, { id: "i", storagePath: "i.png", size: 144 }));
    expect(merged.roleDraft.remoteUploadRefs[role]?.[0]?.id).toBe("a");
    expect(merged.needsResize).toEqual([{ role, canonical: { platform: "android", width: 162, height: 162 }, target: { platform: "ios", width: 144, height: 144 } }]);
    expect(merged.conflicts).toEqual([]);
  });

  it("크기를 모르면(legacy storagePath ref) 활성 이미지를 남기고 버려진 사실을 conflicts에 기록한다", () => {
    const merged = merge(withRef("android", role, { id: "a", storagePath: "a.png" }), withRef("ios", role, { id: "i", storagePath: "i.png", size: 162 }));
    expect(merged.roleDraft.remoteUploadRefs[role]?.[0]?.id).toBe("a");
    expect(merged.needsResize).toEqual([]);
    expect(merged.conflicts).toEqual([{ role, bucket: "remoteUploadRefs", otherPlatform: "ios", reason: "unresolved-size" }]);
  });

  it("정사각이 아니면 활성 이미지를 남기고 기록한다", () => {
    const merged = merge(withRef("android", role, { id: "a", storagePath: "a.png", size: { width: 100, height: 60 } }), withRef("ios", role, { id: "i", storagePath: "i.png", size: 162 }));
    expect(merged.roleDraft.remoteUploadRefs[role]?.[0]?.id).toBe("a");
    expect(merged.conflicts).toEqual([{ role, bucket: "remoteUploadRefs", otherPlatform: "ios", reason: "unresolved-size" }]);
  });

  it("한쪽에만 이미지가 있으면 그 이미지가 공통 role을 채우고 충돌은 없다", () => {
    const merged = merge({ platform: "android", view: viewOf(() => undefined) }, withRef("ios", role, { id: "i", storagePath: "i.png", size: 162 }));
    expect(merged.roleDraft.remoteUploadRefs[role]?.[0]?.id).toBe("i");
    expect(merged.conflicts).toEqual([]);
  });
});

describe("mergeSystemVariantViews: 말풍선 geometry는 그림이 같거나 크기가 같을 때만 채운다", () => {
  const role = "bubble_me_1" as const;

  it("활성에 그림만 있고 geometry가 없을 때: 같은 크기의 다른 파일이면 반대 geometry·반전을 채운다", () => {
    const merged = merge(
      bubbleView("android", { id: "a", storagePath: "a.png", size: { width: 120, height: 80 } }),
      bubbleView("ios", { id: "i", storagePath: "i.png", size: { width: 120, height: 80 } }, otherGeometry, true),
    );
    expect(merged.roleDraft.bubble.geometry[role]).toEqual(otherGeometry);
    expect(merged.roleDraft.bubble.flipX[role]).toBe(true);
    expect(merged.roleDraft.remoteUploadRefs[role]?.[0]?.id).toBe("a");
  });

  it("같은 에셋이면 채운다", () => {
    const merged = merge(bubbleView("android", { id: "a", storagePath: "same.png" }), bubbleView("ios", { id: "i", storagePath: "same.png" }, otherGeometry));
    expect(merged.roleDraft.bubble.geometry[role]).toEqual(otherGeometry);
    expect(merged.conflicts).toEqual([]);
  });

  it("그림 크기가 다르면 채우지 않고 기록한다", () => {
    const merged = merge(
      bubbleView("android", { id: "a", storagePath: "a.png", size: { width: 120, height: 80 } }),
      bubbleView("ios", { id: "i", storagePath: "i.png", size: { width: 90, height: 60 } }, otherGeometry, true),
    );
    expect(merged.roleDraft.bubble.geometry[role]).toBeUndefined();
    expect(merged.roleDraft.bubble.flipX[role]).toBeUndefined();
    expect(merged.conflicts).toContainEqual({ role, bucket: "geometry", otherPlatform: "ios", reason: "bubble-size-mismatch" });
    expect(merged.view.bubbleGeometry[slotId(role, "android")]).toBeUndefined();
  });

  it("그림 크기를 알 수 없으면 채우지 않고 기록한다(옛 insets 편집값도 마찬가지)", () => {
    const other = bubbleView("ios", { id: "i", storagePath: "i.png" });
    other.view.bubbleInsets[slotId(role, "ios")] = { top: 1, right: 2, bottom: 3, left: 4 };
    const merged = merge(bubbleView("android", { id: "a", storagePath: "a.png" }), other);
    expect(merged.roleDraft.bubble.geometry[role]).toBeUndefined();
    expect(merged.roleDraft.bubble.legacy?.[role]).toBeUndefined();
    expect(merged.conflicts).toContainEqual({ role, bucket: "geometry", otherPlatform: "ios", reason: "bubble-size-mismatch" });
  });

  it("활성에 그림이 없으면 반대 그림과 geometry가 함께 들어온다", () => {
    const merged = merge(bubbleView("android", undefined), bubbleView("ios", { id: "i", storagePath: "i.png", size: 100 }, otherGeometry, true));
    expect(merged.roleDraft.remoteUploadRefs[role]?.[0]?.id).toBe("i");
    expect(merged.roleDraft.bubble.geometry[role]).toEqual(otherGeometry);
    expect(merged.roleDraft.bubble.flipX[role]).toBe(true);
    expect(merged.conflicts).toEqual([]);
  });

  it("정사각 크기가 달라 반대 그림이 더 크면 그림과 geometry가 한 단위로 반대쪽 것이 된다", () => {
    const merged = merge(
      bubbleView("android", { id: "a", storagePath: "a.png", size: 100 }, geometry),
      bubbleView("ios", { id: "i", storagePath: "i.png", size: 200 }, otherGeometry, true),
    );
    expect(merged.roleDraft.remoteUploadRefs[role]?.[0]?.id).toBe("i");
    expect(merged.roleDraft.bubble.geometry[role]).toEqual(otherGeometry);
    expect(merged.roleDraft.bubble.flipX[role]).toBe(true);
    expect(merged.needsResize).toHaveLength(1);
  });

  it("정사각 크기가 달라 활성이 더 크면 반대 geometry를 버리고 그 사실을 기록한다", () => {
    const merged = merge(
      bubbleView("android", { id: "a", storagePath: "a.png", size: 200 }, geometry),
      bubbleView("ios", { id: "i", storagePath: "i.png", size: 100 }, otherGeometry),
    );
    expect(merged.roleDraft.bubble.geometry[role]).toEqual(geometry);
    expect(merged.conflicts).toContainEqual({ role, bucket: "geometry", otherPlatform: "ios", reason: "bubble-size-mismatch" });
  });
});
