"use client";

import type { LocalVariant } from "@/lib/theme/localVariants";

/** 로컬 A/B 비교 카드. 색 견본과 짧은 이름만 보인다. */
export function AiLocalVariants({ variants, appliedId, busy, onApply, onGenerate }: {
  variants: readonly LocalVariant[] | null;
  appliedId?: LocalVariant["id"];
  busy: boolean;
  onApply: (variant: LocalVariant) => void;
  /** 같은 요청을 그림까지 새로 그리는 기존 경로로 보낸다. */
  onGenerate: () => void;
}) {
  return (
    <section aria-label="바로 바꾸기" className="grid gap-2">
      {variants ? (
        <div className="grid grid-cols-2 gap-2">
          {variants.map((variant) => (
            <button key={variant.id} type="button" disabled={busy} aria-pressed={appliedId === variant.id} aria-label={`${variant.id}안 ${variant.label} 적용`} onClick={() => onApply(variant)}
              className="tt-press grid gap-2 rounded-xl border border-tt-line bg-tt-surface p-2 text-left transition hover:border-tt-line-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tt-focus-ring disabled:opacity-45 aria-pressed:border-tt-ink aria-pressed:ring-1 aria-pressed:ring-tt-ink">
              <span className="flex h-9 overflow-hidden rounded-lg ring-1 ring-inset ring-black/10" aria-hidden="true">
                {variant.swatches.map((color, index) => <span key={index} className="flex-1" style={{ backgroundColor: color }} />)}
              </span>
              <span className="truncate text-xs font-semibold text-tt-ink">{variant.id} · {variant.label}</span>
            </button>
          ))}
        </div>
      ) : <p role="status" className="text-xs text-tt-ink-muted">바로 바꿀 수 있는 곳이 없어요.</p>}
      <button type="button" disabled={busy} onClick={onGenerate} className="min-h-9 justify-self-start text-xs font-semibold text-tt-ink-soft underline disabled:opacity-45">그림까지 새로 만들기</button>
    </section>
  );
}
