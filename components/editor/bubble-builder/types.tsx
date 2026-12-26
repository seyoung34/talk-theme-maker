"use client";

import { type BubbleBuilderSide, type BubbleBuilderVariant, type BubbleFamilyDesignSpec, type GeneratedBubbleDesign } from "@/lib/theme/bubbleBuilder";
import type { ThemePlatform } from "@/lib/theme/types";

export type DecorationFiles = Partial<Record<string, File>>;

export type BubbleCanvasResize = { width: number; height: number; contentShiftX: number; contentShiftY: number };


export type BubbleBuilderDialogProps = {
  open: boolean;
  side: BubbleBuilderSide;
  variant: BubbleBuilderVariant;
  slotLabel: string;
  platform: ThemePlatform;
  initialSpec?: BubbleFamilyDesignSpec;
  initialDecorationFiles?: DecorationFiles;
  /** 다시 편집할 수 없는 합성 말풍선에서 새로 만든다. 적용하면 교체된다고 위쪽에 알린다. */
  replacesExisting?: boolean;
  onOpenChange: (open: boolean) => void;
  onApply: (result: GeneratedBubbleDesign, decorationFiles: DecorationFiles) => boolean | Promise<boolean>;
  onDecorationReadPendingChange?: (pending: boolean) => void;
};


/** 바깥(다이얼로그)에서 닫기를 요청하는 통로. Esc·바깥 클릭도 ✕와 같은 확인 절차를 타야 한다. */
export type BubbleBuilderEditorHandle = { requestClose: () => void; hasUnsavedChanges: () => boolean; isBusy: () => boolean };


export type BubbleBuilderEditorProps = Omit<BubbleBuilderDialogProps, "open" | "onOpenChange"> & {
  active?: boolean;
  ref?: React.Ref<BubbleBuilderEditorHandle>;
  /**
   * 감싸는 쪽이 높이를 확정해 주는가.
   *
   * 다이얼로그는 확정해 준다(`inset-0` 또는 고정 높이). 그 안에서는 높이를 물려받아 캔버스가
   * 남는 자리를 전부 쓰고 컨트롤만 스크롤한다. `/admin`처럼 문서 흐름에 그냥 놓이는 자리는
   * 물려받을 높이가 없으므로 최소 높이로 버틴다.
   */
  fill?: boolean;
  onClose?: () => void;
  closeOnApply?: boolean;
  onCloseCancelled?: () => void;
};
