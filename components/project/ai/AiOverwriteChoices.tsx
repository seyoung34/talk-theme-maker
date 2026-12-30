"use client";

import { roleToSlot, type CanonicalRole } from "@/lib/theme/role/registry";
import type { ThemePlatform } from "@/lib/theme/types";

export function splitOverwriteRoles(roles: readonly CanonicalRole[], platform: ThemePlatform) {
  const colors: CanonicalRole[] = [], images: CanonicalRole[] = [];
  for (const role of roles) {
    const slot = roleToSlot(role, platform) ?? roleToSlot(role, platform === "android" ? "ios" : "android");
    (slot?.kind === "color" ? colors : images).push(role);
  }
  return { colors, images };
}

function names(roles: readonly CanonicalRole[], platform: ThemePlatform) {
  const labels = roles.map(role => (roleToSlot(role, platform) ?? roleToSlot(role, platform === "android" ? "ios" : "android"))?.label ?? "기타 요소");
  return `${labels.slice(0, 2).join(", ")}${labels.length > 2 ? " 외" : ""}`;
}

export function AiOverwriteChoices({ roles, platform, overwriteColors, setOverwriteColors, overwriteImages, setOverwriteImages }: {
  roles: readonly CanonicalRole[]; platform: ThemePlatform; overwriteColors: boolean; setOverwriteColors: (value: boolean) => void; overwriteImages: boolean; setOverwriteImages: (value: boolean) => void;
}) {
  const { colors, images } = splitOverwriteRoles(roles, platform);
  return <>
    {colors.length > 0 && <label className="flex min-h-9 items-center gap-2"><input type="checkbox" checked={overwriteColors} onChange={e => setOverwriteColors(e.target.checked)} />직접 고친 색 {colors.length}곳도 바꿔요 ({names(colors, platform)})</label>}
    {images.length > 0 && <label className="flex min-h-9 items-center gap-2"><input type="checkbox" checked={overwriteImages} onChange={e => setOverwriteImages(e.target.checked)} />직접 고친 이미지·요소 {images.length}곳도 바꿔요 ({names(images, platform)})</label>}
  </>;
}
