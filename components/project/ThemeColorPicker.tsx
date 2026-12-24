"use client";

import { useCallback, useEffect, useId, useRef, useState, type ReactElement } from "react";
import * as Popover from "@radix-ui/react-popover";
import { ColorWheelPanel } from "@/components/project/color-picker/ColorWheelPanel";
import { addRecentColor } from "@/components/project/color-picker/recentColors";
import { setThemeColorRgb, themeColorRgbHex } from "@/lib/theme/color";

type ThemeColorPickerProps = {
  value: string;
  label: string;
  onChange: (value: string) => void;
  children: ReactElement;
  /** 스와치 첫 줄에 보일 현재 테마·어울리는 색. */
  suggestions?: readonly string[];
};

function useRafColorChange(onChange: ThemeColorPickerProps["onChange"]) {
  const onChangeRef = useRef(onChange);
  const pendingValueRef = useRef<string | null>(null);
  const frameRef = useRef<number | null>(null);

  onChangeRef.current = onChange;

  const flush = useCallback(() => {
    if (frameRef.current !== null) {
      window.cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
    }
    const pendingValue = pendingValueRef.current;
    pendingValueRef.current = null;
    if (pendingValue !== null) onChangeRef.current(pendingValue);
  }, []);

  const schedule = useCallback((value: string) => {
    pendingValueRef.current = value;
    if (frameRef.current !== null) return;
    frameRef.current = window.requestAnimationFrame(() => {
      frameRef.current = null;
      const pendingValue = pendingValueRef.current;
      pendingValueRef.current = null;
      if (pendingValue !== null) onChangeRef.current(pendingValue);
    });
  }, []);

  useEffect(() => () => {
    if (frameRef.current !== null) window.cancelAnimationFrame(frameRef.current);
  }, []);

  return { flush, schedule };
}

export function ThemeColorPicker({ value, label, onChange, children, suggestions }: ThemeColorPickerProps) {
  const [open, setOpen] = useState(false);
  const { flush, schedule } = useRafColorChange(onChange);
  // 드래그 중간값은 남기지 않고, 피커를 닫을 때의 마지막 색 하나만 최근 색에 기록한다.
  const openedRef = useRef("");
  const pickedRef = useRef<string | null>(null);
  const recordRecent = useCallback(() => {
    if (pickedRef.current && pickedRef.current !== openedRef.current) addRecentColor(pickedRef.current);
    pickedRef.current = null;
  }, []);
  useEffect(() => recordRecent, [recordRecent]);
  const handleOpenChange = (nextOpen: boolean) => {
    if (nextOpen) openedRef.current = themeColorRgbHex(value);
    else {
      flush();
      recordRecent();
    }
    setOpen(nextOpen);
  };
  const pick = (rgbHex: string) => {
    pickedRef.current = rgbHex;
    schedule(setThemeColorRgb(value, rgbHex));
  };
  const titleId = useId();
  const descriptionId = useId();
  const title = `${label} 색상 선택`;
  const description = "원형 색상환, 채도·밝기 슬라이더, 색 견본으로 색상을 선택합니다. 변경한 색상은 즉시 미리보기에 반영됩니다.";

  // 데스크톱/모바일 모두 팝오버로 통일한다. 모달+배경 블러는 적용 색상을 가려 확인이 어렵다.
  return (
    <Popover.Root open={open} onOpenChange={handleOpenChange}>
      <Popover.Trigger asChild>{children}</Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          side="bottom"
          align="start"
          sideOffset={8}
          collisionPadding={12}
          onEscapeKeyDown={(event) => event.stopPropagation()}
          className="radix-popover-content z-[111] max-h-[min(var(--radix-popover-content-available-height),52dvh)] lg:max-h-[var(--radix-popover-content-available-height)] w-[min(312px,calc(100vw-24px))] overflow-y-auto overscroll-contain rounded-2xl border border-[var(--color-outline-variant)] bg-white shadow-[0_16px_40px_rgba(15,23,42,0.22)] outline-none"
        >
          <span className="sr-only" id={titleId}>{title}</span>
          <span className="sr-only" id={descriptionId}>{description}</span>
          <div role="dialog" aria-modal="false" aria-labelledby={titleId} aria-describedby={descriptionId}>
            <div className="p-3">
              <ColorWheelPanel value={themeColorRgbHex(value)} label={label} onChange={pick} suggestions={suggestions} />
            </div>
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
