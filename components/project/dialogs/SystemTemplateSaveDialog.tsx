"use client";

import { useLayoutEffect, useRef, useState } from "react";
import type { SystemTemplatePricingType, SystemTemplateStatus, SystemTemplateVisibility } from "@/lib/theme/systemTemplates";
import { templateNameMaxLength, validateTemplateName } from "@/lib/theme/templateName";

const systemTemplateStatusLabels: Record<SystemTemplateStatus, string> = { draft: "초안", published: "게시됨", archived: "보관됨" };
const systemTemplateVisibilityLabels: Record<SystemTemplateVisibility, string> = { private: "비공개", public: "전체 공개" };
const systemTemplatePricingLabels: Record<SystemTemplatePricingType, string> = { free: "무료", paid: "유료 결제", credit: "크레딧" };

export function SystemTemplateSaveDialog({
  isSaving, title, description, tags, status, visibility, pricingType, priceAmount, creditCost, onClose,
  onTitleChange, onDescriptionChange, onTagsChange, onStatusChange, onVisibilityChange, onPricingTypeChange,
  onPriceAmountChange, onCreditCostChange, onSubmit, roleChanges, onConfirmRoleChanges,
}: {
  isSaving: boolean; title: string; description: string; tags: string; status: SystemTemplateStatus;
  visibility: SystemTemplateVisibility; pricingType: SystemTemplatePricingType; priceAmount: string; creditCost: string;
  onClose: () => void; onTitleChange: (value: string) => void; onDescriptionChange: (value: string) => void;
  onTagsChange: (value: string) => void; onStatusChange: (value: SystemTemplateStatus) => void;
  onVisibilityChange: (value: SystemTemplateVisibility) => void; onPricingTypeChange: (value: SystemTemplatePricingType) => void;
  onPriceAmountChange: (value: string) => void; onCreditCostChange: (value: string) => void; onSubmit: () => void;
  roleChanges?: { platform: string; role: string }[] | null; onConfirmRoleChanges?: (confirmed: boolean) => void;
}) {
  const [initialTitle] = useState(title);
  const titleValidation = validateTemplateName(title);
  const isUnchangedLegacyTitle = title === initialTitle;
  const canSubmit = !titleValidation.error || isUnchangedLegacyTitle;
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const saveDialogRef = useRef<HTMLElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const wasConfirming = useRef(false);

  useLayoutEffect(() => {
    if (roleChanges) {
      confirmRef.current?.focus();
      wasConfirming.current = true;
    } else if (wasConfirming.current) {
      if (saveDialogRef.current) {
        saveDialogRef.current.tabIndex = -1;
        saveDialogRef.current.focus();
      }
      wasConfirming.current = false;
    }
  }, [roleChanges]);

  return (
    <div className="tt-dialog-overlay fixed inset-0 z-[100] grid place-items-center bg-[rgba(15,23,42,0.42)] p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label="시스템 템플릿 저장">
      <section ref={saveDialogRef} className="tt-dialog-card grid w-full max-w-[560px] gap-5 rounded-[18px] border border-[var(--tt-line)] bg-white p-5 shadow-[0_24px_60px_rgba(15,23,42,0.18)]">
        {roleChanges ? <div role="alertdialog" aria-modal="true" aria-label="변경 확인" onKeyDown={(event) => { if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); onConfirmRoleChanges?.(false); } }} className="tt-dialog-overlay fixed inset-0 z-[110] grid place-items-center bg-black/40 p-4"><div className="tt-dialog-card grid max-h-[80vh] w-full max-w-md gap-4 overflow-auto rounded-[18px] border border-[var(--tt-line)] bg-[var(--tt-surface)] p-5 text-[var(--tt-ink)]"><h2 className="text-lg font-semibold">이번 저장으로 바뀌는 플랫폼·role</h2><ul className="list-inside list-disc">{roleChanges.map(change => <li key={`${change.platform}:${change.role}`}>{change.platform} · {change.role}</li>)}</ul><div className="flex justify-end gap-2"><button type="button" className="tt-press rounded-xl border border-[var(--tt-line)] px-4 py-2" onClick={() => onConfirmRoleChanges?.(false)}>취소</button><button ref={confirmRef} type="button" className="tt-press rounded-xl bg-[var(--tt-ink)] px-4 py-2 text-[var(--tt-surface)]" onClick={() => onConfirmRoleChanges?.(true)}>확인하고 저장</button></div></div></div> : null}
        <div className="flex items-start justify-between gap-4"><div className="grid gap-1"><h2 className="text-lg font-semibold text-[var(--tt-ink)]">시스템 템플릿으로 저장</h2><p className="text-sm text-[var(--tt-ink-muted)]">현재 편집 상태를 basic 기반 overrides로 저장합니다.</p></div><button type="button" className="rounded-full border border-[var(--tt-line)] px-3 py-1 text-sm font-semibold text-[var(--tt-ink-soft)]" onClick={onClose} disabled={isSaving}>닫기</button></div>
        <div className="grid gap-3 md:grid-cols-2">
          <label className="grid gap-2 md:col-span-2"><span className="text-sm font-semibold text-[var(--tt-ink)]">Title</span><input type="text" value={title} onChange={(event) => onTitleChange(event.currentTarget.value)} disabled={isSaving} maxLength={templateNameMaxLength * 2} aria-invalid={Boolean(titleValidation.error) && !isUnchangedLegacyTitle} className="h-11 rounded-xl border border-[var(--tt-line-strong)] bg-white px-3 text-sm font-medium text-[var(--tt-ink)] outline-none transition focus:border-[var(--tt-focus-ring)]" /><span className={`flex justify-between text-xs ${titleValidation.error && !isUnchangedLegacyTitle ? "font-semibold text-[#dc2626]" : "text-[var(--tt-ink-muted)]"}`}><span>{titleValidation.error && !isUnchangedLegacyTitle ? titleValidation.error : ""}</span><span>{Array.from(title.trim()).length}/{templateNameMaxLength}</span></span></label>
          <label className="grid gap-2 md:col-span-2"><span className="text-sm font-semibold text-[var(--tt-ink)]">Description</span><textarea value={description} onChange={(event) => onDescriptionChange(event.currentTarget.value)} disabled={isSaving} className="min-h-20 rounded-xl border border-[var(--tt-line-strong)] bg-white px-3 py-2 text-sm font-medium text-[var(--tt-ink)] outline-none transition focus:border-[var(--tt-focus-ring)]" /></label>
          <label className="grid gap-2 md:col-span-2"><span className="text-sm font-semibold text-[var(--tt-ink)]">Tags</span><input type="text" value={tags} onChange={(event) => onTagsChange(event.currentTarget.value)} disabled={isSaving} placeholder="쉼표로 구분" className="h-11 rounded-xl border border-[var(--tt-line-strong)] bg-white px-3 text-sm font-medium text-[var(--tt-ink)] outline-none transition focus:border-[var(--tt-focus-ring)]" /></label>
          <div className="grid gap-3 rounded-2xl border border-[var(--tt-line)] bg-[var(--tt-surface-faint)] px-4 py-3 md:col-span-2">
            <button type="button" className="flex items-center justify-between gap-3 text-left text-sm font-semibold text-[var(--tt-ink)]" onClick={() => setAdvancedOpen((current) => !current)} disabled={isSaving}><span>고급 설정</span><span className="text-xs text-[var(--tt-ink-muted)]">{advancedOpen ? "접기" : "열기"}</span></button>
            {advancedOpen ? <div className="grid gap-3 md:grid-cols-2">
              <SelectField label="상태" value={status} options={["draft", "published", "archived"]} optionLabels={systemTemplateStatusLabels} disabled={isSaving} onChange={(value) => onStatusChange(value as SystemTemplateStatus)} />
              <SelectField label="공개 범위" value={visibility} options={["private", "public"]} optionLabels={systemTemplateVisibilityLabels} disabled={isSaving} onChange={(value) => onVisibilityChange(value as SystemTemplateVisibility)} />
              <SelectField label="가격 정책" value={pricingType} options={["free", "paid", "credit"]} optionLabels={systemTemplatePricingLabels} disabled={isSaving} onChange={(value) => onPricingTypeChange(value as SystemTemplatePricingType)} />
              {pricingType === "paid" ? <label className="grid gap-2"><span className="text-sm font-semibold text-[var(--tt-ink)]">판매 가격</span><input type="number" min="0" value={priceAmount} onChange={(event) => onPriceAmountChange(event.currentTarget.value)} disabled={isSaving} className="h-11 rounded-xl border border-[var(--tt-line-strong)] bg-white px-3 text-sm font-medium text-[var(--tt-ink)] outline-none transition focus:border-[var(--tt-focus-ring)]" /></label> : null}
              {pricingType === "credit" ? <label className="grid gap-2"><span className="text-sm font-semibold text-[var(--tt-ink)]">필요 크레딧</span><input type="number" min="0" value={creditCost} onChange={(event) => onCreditCostChange(event.currentTarget.value)} disabled={isSaving} className="h-11 rounded-xl border border-[var(--tt-line-strong)] bg-white px-3 text-sm font-medium text-[var(--tt-ink)] outline-none transition focus:border-[var(--tt-focus-ring)]" /></label> : null}
            </div> : null}
          </div>
        </div>
        <div className="flex justify-end gap-2"><button type="button" className="rounded-xl border border-[var(--tt-line-strong)] bg-white px-4 py-2 text-sm font-semibold text-[var(--tt-ink-soft)]" onClick={onClose} disabled={isSaving}>취소</button><button type="button" className="tt-press rounded-xl bg-[var(--tt-ink)] px-4 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50" onClick={onSubmit} disabled={!canSubmit || isSaving}>{isSaving ? "저장 중.." : "저장"}</button></div>
      </section>
    </div>
  );
}

function SelectField({ label, value, options, optionLabels, disabled, onChange }: { label: string; value: string; options: string[]; optionLabels?: Record<string, string>; disabled: boolean; onChange: (value: string) => void }) {
  return <label className="grid gap-2"><span className="text-sm font-semibold text-[var(--tt-ink)]">{label}</span><select value={value} disabled={disabled} onChange={(event) => onChange(event.currentTarget.value)} className="h-11 rounded-xl border border-[var(--tt-line-strong)] bg-white px-3 text-sm font-medium text-[var(--tt-ink)] outline-none transition focus:border-[var(--tt-focus-ring)]">{options.map((option) => <option key={option} value={option}>{optionLabels?.[option] ?? option}</option>)}</select></label>;
}
