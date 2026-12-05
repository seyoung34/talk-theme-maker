"use client";
import { useEffect, useState } from "react";
import { X } from "lucide-react";

export function PreviewHint({ suppressed = false }: { suppressed?: boolean }) {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    try { setVisible(!localStorage.getItem("tt:preview-hint:v1")); } catch { /* Optional hint. */ }
    const dismiss = () => {
      setVisible(false);
      try { localStorage.setItem("tt:preview-hint:v1", "dismissed"); } catch { /* Optional storage. */ }
    };
    document.addEventListener("tt-preview-interaction", dismiss);
    return () => document.removeEventListener("tt-preview-interaction", dismiss);
  }, []);
  if (!visible || suppressed) return null;
  return <div role="status" className="absolute inset-x-0 bottom-16 z-40 mx-auto flex w-max max-w-full items-center rounded-xl bg-tt-ink pl-3 text-xs font-semibold text-tt-surface shadow-lg"><span>미리보기를 눌러 바로 바꿔 보세요</span><button type="button" aria-label="미리보기 힌트 닫기" className="grid size-11 place-items-center" onClick={() => document.dispatchEvent(new Event("tt-preview-interaction"))}><X size={14} /></button></div>;
}
