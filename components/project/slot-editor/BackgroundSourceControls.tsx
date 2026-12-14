"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Maximize2, Minimize2 } from "lucide-react";
import { SelectionIndicator } from "@/components/common/SelectionIndicator";
import { useSharedUploadPreviewUrls } from "@/components/project/slot-editor/UploadPreviewUrlsContext";
import { buildSlotCandidates, disabledImageCandidateId, type SlotCandidate } from "@/components/project/projectModel";
import type { SlotEditorSharedProps } from "@/components/project/slot-editor/types";
import type { ThemeAssetSlot } from "@/lib/theme/templates";

export type BackgroundSourceMode = "image" | "color";

type BackgroundSourceControlsProps = Pick<
  SlotEditorSharedProps,
  "slots" | "uploads" | "colors" | "selections" | "adminAssets" | "templateId" | "template" | "onSelectCandidate" | "onSelectAdminAsset"
> & {
  imageSlot: ThemeAssetSlot;
  colorSlot: ThemeAssetSlot;
  /**
   * 이미지 모드 내용. 후보를 적용할 때 `onCandidateApplied`를 불러야 전환 상태가 선택과 다시 맞춰진다.
   * 데스크톱·모바일이 각자 레이아웃을 넘기고, 전환 규칙은 여기서 한 번만 정의한다.
   */
  renderImage: (helpers: { onCandidateApplied: () => void }) => ReactNode;
  /** 색상 모드 내용. 데스크톱은 `ColorEditor`, 모바일은 `ColorControls`를 그린다. */
  renderColor: () => ReactNode;
  /**
   * 후보 펼쳐 보기 토글. 전환 바 오른쪽 **같은 자리**에 두고 색상 모드에서는 비활성화한다.
   * 색상 모드에는 펼칠 후보 그리드가 없어서, 예전처럼 헤더에 두면 누를 수는 있어도 아무것도 바뀌지 않았다.
   */
  expandToggle?: { expanded: boolean; onToggle: () => void };
};

/**
 * 배경 이미지 ↔ 대체 색상 전환. 이미지를 끄면 `disabledImageCandidateId`를 선택해 색상 슬롯이 쓰이게 한다.
 */
export function BackgroundSourceControls({
  imageSlot,
  colorSlot,
  slots,
  uploads,
  colors,
  selections,
  adminAssets,
  templateId,
  template,
  onSelectCandidate,
  onSelectAdminAsset,
  renderImage,
  renderColor,
  expandToggle,
}: BackgroundSourceControlsProps) {
  const [modeOverride, setModeOverride] = useState<BackgroundSourceMode | null>(null);
  const previousImage = useRef<string | null>(null);
  const uploadPreviewUrls = useSharedUploadPreviewUrls(uploads);
  const imageDisabled = selections[imageSlot.id] === disabledImageCandidateId;
  const mode: BackgroundSourceMode = modeOverride ?? (imageDisabled ? "color" : "image");

  useEffect(() => {
    setModeOverride(null);
    previousImage.current = null;
  }, [imageSlot.id, colorSlot.id]);

  const applyImageCandidate = (candidate: SlotCandidate) => {
    setModeOverride(null);
    if (candidate.source === "admin" && candidate.adminAsset) {
      onSelectAdminAsset(imageSlot, candidate.adminAsset);
      return;
    }
    onSelectCandidate(imageSlot, candidate.id);
  };

  const selectImageMode = () => {
    setModeOverride("image");
    // 이미지 후보는 전환을 눌렀을 때만 필요하다. 렌더마다 계산하지 않는다.
    const imageCandidates = buildSlotCandidates(imageSlot, uploads, colors, selections, templateId, template, slots, adminAssets, uploadPreviewUrls)
      .filter((candidate) => candidate.id !== disabledImageCandidateId);
    const selectedCandidate = imageCandidates.find((candidate) => candidate.selected);
    const restored = selectedCandidate ?? imageCandidates.find((candidate) => candidate.id === previousImage.current) ?? imageCandidates[0];
    if (restored) applyImageCandidate(restored);
  };

  const selectColorMode = () => {
    if (!imageDisabled) previousImage.current = selections[imageSlot.id] ?? null;
    setModeOverride(null);
    onSelectCandidate(imageSlot, disabledImageCandidateId);
  };

  return (
    <div className="grid min-w-0 gap-6 lg:gap-8">
      <div className="flex items-center gap-2">
        <div className="relative grid min-w-0 flex-1 grid-cols-2 gap-1 rounded-full bg-tt-surface-quiet p-1" role="group" aria-label="배경 설정 방식">
          <SelectionIndicator activeKey={mode} className="rounded-full border border-tt-line bg-tt-surface shadow-sm" />
          <button
            type="button"
            data-indicator-active={mode === "image" ? "" : undefined}
            className={`relative min-h-11 rounded-full px-3 text-[13px] font-bold focus-visible:outline-2 focus-visible:outline-tt-focus-ring ${mode === "image" ? "text-tt-ink" : "text-tt-ink-soft"}`}
            aria-pressed={mode === "image"}
            onClick={selectImageMode}
          >
            이미지로 설정
          </button>
          <button
            type="button"
            data-indicator-active={mode === "color" ? "" : undefined}
            className={`relative min-h-11 rounded-full px-3 text-[13px] font-bold focus-visible:outline-2 focus-visible:outline-tt-focus-ring ${mode === "color" ? "text-tt-ink" : "text-tt-ink-soft"}`}
            aria-pressed={mode === "color"}
            onClick={selectColorMode}
          >
            색상으로 설정
          </button>
        </div>
        {expandToggle ? (
          <button
            type="button"
            className="grid size-11 shrink-0 place-items-center rounded-full text-tt-link focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tt-focus-ring disabled:opacity-40"
            onClick={expandToggle.onToggle}
            disabled={mode === "color"}
            aria-pressed={expandToggle.expanded}
            aria-label={expandToggle.expanded ? "후보 간단히 보기" : "후보 펼쳐 보기"}
            title={expandToggle.expanded ? "간단히 보기" : "펼쳐 보기"}
          >
            <span className="grid size-8 place-items-center rounded-full border border-tt-line-strong bg-tt-surface-quiet transition hover:bg-tt-stage" aria-hidden="true">
              {expandToggle.expanded ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
            </span>
          </button>
        ) : null}
      </div>

      {mode === "image" ? renderImage({ onCandidateApplied: () => setModeOverride(null) }) : renderColor()}
    </div>
  );
}
