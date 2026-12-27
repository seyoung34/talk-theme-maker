"use client";

import type { CSSProperties } from "react";
import { adminAssetListTileUrl, type AdminAssetListItem } from "@/lib/theme/adminAssetList";

/** 투명 영역을 흰색이 아닌 체커무늬로 표시하기 위한 배경 스타일. */
export const TRANSPARENCY_CHECKER_STYLE: CSSProperties = {
  backgroundColor: "#ffffff",
  backgroundImage:
    "linear-gradient(45deg, var(--tt-line) 25%, transparent 25%), linear-gradient(-45deg, var(--tt-line) 25%, transparent 25%), linear-gradient(45deg, transparent 75%, var(--tt-line) 75%), linear-gradient(-45deg, transparent 75%, var(--tt-line) 75%)",
  backgroundSize: "18px 18px",
  backgroundPosition: "0 0, 0 9px, 9px -9px, -9px 0",
};


type Shape = "portrait" | "default";

export function libraryGridClass(shape: Shape) {
  return shape === "portrait" ? "grid grid-cols-[repeat(auto-fill,minmax(148px,1fr))] gap-3"
    : "grid grid-cols-[repeat(auto-fill,minmax(164px,1fr))] gap-3";
}

export function AdminAssetCard({ shape, asset, selected, count, onEdit, disabled }: {
  shape: Shape;
  asset: AdminAssetListItem;
  selected: boolean;
  count?: number;
  onEdit: (opener: HTMLButtonElement) => void;
  disabled: boolean;
}) {
  const url = adminAssetListTileUrl(asset);
  const platforms = new Set(asset.targets.map(target => target.platform));
  const only = platforms.size === 1 ? asset.targets[0].platform : platforms.size === 0 ? asset.platform : undefined;
  const badge = only === "ios" ? "iOS 한정" : only === "android" ? "Android 한정" : asset.variantPlatforms.length ? "OS 전용본" : null;
  return <article aria-label={asset.title + (selected ? " · 수정 중" : "")} className={(shape === "portrait" ? "" : "h-[212px] ") + "relative min-w-0 overflow-hidden rounded-xl border border-tt-line bg-white transition hover:shadow-md " + (selected ? "ring-2 ring-blue-500" : "")}>
    <div className={shape === "portrait" ? "aspect-[9/16] bg-tt-surface-faint" : "h-36 bg-tt-surface-faint"} style={asset.assetKind === "background" ? undefined : TRANSPARENCY_CHECKER_STYLE}>
      {shape === "portrait" && url ?
        // eslint-disable-next-line @next/next/no-img-element
        <img alt="" src={url} className="size-full object-contain" /> :
        <div className="size-full bg-contain bg-center bg-no-repeat" style={{ backgroundImage: url ? "url(" + url + ")" : undefined }} />}
    </div>
    <div className="px-3 py-2">
      {asset.enabled === false && <span className="absolute left-2 top-2 rounded-md bg-slate-800 px-2 py-1 text-xs font-bold text-white">비공개</span>}
      <strong className="block truncate text-sm">{asset.title}</strong>
      <div className="mt-1 flex items-center justify-between text-xs text-tt-ink-muted">
        <span id={"usage-" + asset.id}>{count === undefined ? "연결 확인 필요" : "템플릿 " + count + "개"}</span>
        {badge && <span className="rounded bg-blue-50 px-1 text-[10px] font-semibold text-blue-800">{badge}</span>}
      </div>
    </div>
    <button type="button" disabled={disabled} onClick={event => onEdit(event.currentTarget)} aria-label={asset.title + " 에셋 상세 보기"} aria-describedby={"usage-" + asset.id} className="absolute inset-0 cursor-pointer rounded-xl focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500" />
  </article>;
}

export function AdminAssetSkeletonGrid({ shape }: { shape: Shape }) {
  return <div className={libraryGridClass(shape)}>
    {Array.from({ length: 12 }, (_, index) => <div key={index} className="animate-pulse rounded-xl bg-tt-line">
      {shape === "portrait" ? <><div className="aspect-[9/16]" /><div className="h-14" /></> : <div className="h-[212px]" />}
    </div>)}
  </div>;
}
