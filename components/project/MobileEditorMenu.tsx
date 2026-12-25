"use client";

import { useAppChannel } from "@/components/runtime/AppChannelProvider";
import * as Popover from "@radix-ui/react-popover";
import { CloudUpload, Download, MoreHorizontal, Save } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";

export function MobileEditorMenu({ platformControl, isAdminMode, isSaving, isExporting, onSave, onExport, tabIndex }: {
  platformControl?: ReactNode;
  isAdminMode: boolean;
  isSaving: boolean;
  isExporting: boolean;
  onSave: () => void;
  onExport: () => void;
  tabIndex?: number;
}) {
  const { isAndroidPlayApp } = useAppChannel();
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  function openDialog(action: () => void) {
    // The menu item unmounts before the dialog can return focus to it.
    trigger.current?.focus({ preventScroll: true });
    setOpen(false);
    action();
  }
  useEffect(() => { if (tabIndex === -1) setOpen(false); }, [tabIndex]);
  return <Popover.Root open={open} onOpenChange={setOpen}>
    <Popover.Trigger asChild><button ref={trigger} data-editor-menu-trigger type="button" aria-label="편집 메뉴" tabIndex={tabIndex} className="grid size-11 place-items-center rounded-xl border border-tt-line bg-tt-surface text-tt-ink"><MoreHorizontal size={20} aria-hidden="true" /></button></Popover.Trigger>
    <Popover.Portal><Popover.Content align="end" sideOffset={8} collisionPadding={12} onOpenAutoFocus={(event) => event.preventDefault()} className="radix-popover-content z-50 w-56 rounded-2xl border border-tt-line bg-tt-surface p-3 shadow-tt-dialog outline-none" aria-label="편집 메뉴">
      {platformControl ? <div className="mb-2 flex justify-center border-b border-tt-line pb-3">{platformControl}</div> : null}
      <button type="button" disabled={isSaving} onClick={() => openDialog(onSave)} className="flex min-h-11 w-full items-center justify-between rounded-lg px-3 text-left text-sm font-bold disabled:opacity-50">{isAdminMode ? "시스템 템플릿 저장" : "내 템플릿으로 저장"}<Save size={18} aria-hidden="true" /></button>
      <button type="button" disabled={isExporting} onClick={() => openDialog(onExport)} className="flex min-h-11 w-full items-center justify-between rounded-lg px-3 text-left text-sm font-bold disabled:opacity-50">{isAndroidPlayApp ? <>계정에 저장<CloudUpload size={18} aria-hidden="true" /></> : <>다운로드<Download size={18} aria-hidden="true" /></>}</button>
    </Popover.Content></Popover.Portal>
  </Popover.Root>;
}
