"use client";

import { useEffect, useId, useState } from "react";

const fullHex = /^#?[0-9a-f]{6}$/i;

/** 잘못 입력한 값은 지우지 않고 남겨 둔 채 짧게 안내한다. */
export function HexField({ label, value, mixed = false, normalize, onCommit }: {
  label: string;
  value: string;
  mixed?: boolean;
  normalize: (raw: string) => string | undefined | null;
  onCommit: (color: string) => void;
}) {
  const [draft, setDraft] = useState(mixed ? "" : value);
  const [invalid, setInvalid] = useState(false);
  const errorId = useId();
  useEffect(() => {
    setDraft(mixed ? "" : value);
    setInvalid(false);
  }, [value, mixed]);
  const commit = (raw: string) => {
    const text = raw.trim();
    if (!text && mixed) return setInvalid(false);
    const color = normalize(text);
    setInvalid(!color);
    if (!color) return;
    setDraft(color);
    if (mixed || color !== value) onCommit(color);
  };
  return (
    <span className="grid gap-1">
      <input
        type="text"
        aria-label={label}
        aria-invalid={invalid}
        aria-describedby={invalid ? errorId : undefined}
        spellCheck={false}
        placeholder={mixed ? "혼합" : undefined}
        value={draft}
        className={`w-24 rounded-lg border bg-tt-surface p-2 font-mono text-base text-tt-ink placeholder:text-neutral-400 sm:text-sm ${invalid ? "border-[#ef4444]" : "border-tt-line"}`}
        onChange={(event) => {
          setDraft(event.target.value);
          setInvalid(false);
          if (fullHex.test(event.target.value.trim())) commit(event.target.value);
        }}
        onBlur={(event) => commit(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== "Enter") return;
          event.preventDefault();
          commit(event.currentTarget.value);
        }}
      />
      {invalid ? <span id={errorId} role="alert" className="text-[11px] font-semibold text-[#b91c1c]">#RRGGBB로 입력해 주세요.</span> : null}
    </span>
  );
}
