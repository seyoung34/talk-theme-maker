"use client";
import type { ReactNode } from "react";

export function MobileAiSheetContent({ onEdit, children }: { onEdit: () => void; children: ReactNode }) {
  return <div className="flex min-h-0 min-w-0 flex-1 flex-col">
    <header className="flex shrink-0 items-center justify-between"><h2 className="font-bold">AI</h2><button type="button" className="min-h-11 px-3" onClick={onEdit}>직접 편집</button></header>
    {children}
  </div>;
}
