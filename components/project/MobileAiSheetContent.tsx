"use client";
import { ArrowLeft } from "lucide-react";
import type { ReactNode } from "react";

export function MobileAiSheetContent({ onEdit, children }: { onEdit: () => void; children: ReactNode }) {
  return <div className="flex min-h-0 min-w-0 flex-1 flex-col">
    <header className="flex shrink-0 items-center justify-between"><button type="button" className="min-h-11 min-w-11 px-3" aria-label="편집 패널로 돌아가기" onClick={onEdit}><ArrowLeft size={18} aria-hidden="true" /></button></header>
    {children}
  </div>;
}
