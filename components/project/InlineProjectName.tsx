"use client";
import { useRef, useState } from "react";
import { templateNameMaxLength, validateTemplateName } from "@/lib/theme/templateName";

export function InlineProjectName({ value, onSave, tabIndex }: { value: string; onSave: (name: string) => void; tabIndex?: number }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const cancelled = useRef(false);
  const commit = () => {
    if (!cancelled.current) {
      const result = validateTemplateName(draft);
      if (!result.error) onSave(result.value);
    }
    setEditing(false);
  };
  return editing ? <input autoFocus aria-label="템플릿 이름" value={draft} maxLength={templateNameMaxLength} className="block min-h-11 w-full min-w-0 bg-transparent font-inherit outline-none focus-visible:shadow-[0_1px_0_var(--tt-focus-ring)]" onChange={event => setDraft(event.target.value)} onBlur={commit} onKeyDown={event => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Enter") event.currentTarget.blur();
    if (event.key === "Escape") { cancelled.current = true; setEditing(false); }
  }} /> : <button type="button" tabIndex={tabIndex} title="이름 수정" className="block min-h-11 min-w-11 max-w-full truncate rounded-lg px-1 text-left hover:bg-tt-surface-quiet focus-visible:outline-2 focus-visible:outline-tt-focus-ring" onClick={() => { cancelled.current = false; setDraft(value); setEditing(true); }}>{value}</button>;
}
