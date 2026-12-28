"use client";

import { useState, type ChangeEvent } from "react";
import type { ApplyEngineResultOutcome } from "@/components/project/hooks/useAiResultApply";
import { isLocalReviewEnabled } from "@/components/project/localReview";
import { readLocalResultFolder, type LocalResultFolderOutcome } from "@/lib/theme/engineResult/localResultFolder";
import { allCanonicalRoles, type CanonicalRole } from "@/lib/theme/role/registry";

export type ApplyResultFolderFn = (
  rawManifest: unknown,
  files: ReadonlyMap<string, Blob>,
  options?: { name?: string; overwriteRoles?: readonly CanonicalRole[] },
) => Promise<ApplyEngineResultOutcome>;

type Loaded = Extract<LocalResultFolderOutcome, { ok: true }>;
type Status =
  | { phase: "idle" }
  | { phase: "busy" }
  | { phase: "compare"; loaded: Loaded }
  | { phase: "done"; message: string }
  | { phase: "error"; message: string; details: string[] };

const failureMessages: Record<Extract<ApplyEngineResultOutcome, { ok: false }>["reason"], string> = {
  disabled: "지금은 적용할 수 없어요. NEXT_PUBLIC_ROLE_DRAFT_READ_ENABLED=1로 켰는지 확인해 주세요.",
  busy: "다른 저장·내보내기·적용이 진행 중이에요. 잠시 뒤 다시 골라 주세요.",
  manifest: "manifest를 검증하지 못했어요.",
  import: "결과를 편집 초안으로 바꾸지 못했어요.",
  comparison: "직접 수정한 항목이 있어요.",
  autosave: "화면에는 적용했지만 자동 저장에 실패했어요.",
};

const buttonClass = "tt-press rounded-xl border border-tt-line bg-tt-surface px-2.5 py-1.5 text-xs font-semibold text-tt-ink hover:border-tt-line-strong";

/** 개발 전용: 저장해 둔 factory-v2 결과 폴더를 AI 생성 없이 다시 적용한다. 운영 빌드에서는 아무것도 그리지 않는다. */
export function DevResultFolderLoader({ onApply }: { onApply: ApplyResultFolderFn }) {
  const [status, setStatus] = useState<Status>({ phase: "idle" });
  if (!isLocalReviewEnabled()) return null;

  const apply = async (loaded: Loaded, overwriteRoles?: readonly CanonicalRole[]) => {
    setStatus({ phase: "busy" });
    try {
      const outcome = await onApply(loaded.manifest, loaded.files, { name: loaded.manifest.plan.titleKo, overwriteRoles });
      if (outcome.ok) {
        const fallback = outcome.summary.bubbleFallback;
        setStatus(fallback
          ? { phase: "error", message: "말풍선을 뺀 나머지를 적용했어요. 말풍선 합성에 실패했습니다.", details: fallback.issues }
          : { phase: "done", message: `적용했어요: ${loaded.manifestPath} (revision ${loaded.manifest.revision})` });
      } else if (outcome.reason === "comparison") {
        setStatus({ phase: "compare", loaded });
      } else {
        setStatus({ phase: "error", message: failureMessages[outcome.reason], details: outcome.issues ?? [] });
      }
    } catch (error) {
      setStatus({ phase: "error", message: "적용하는 중 오류가 났어요.", details: [error instanceof Error ? error.message : String(error)] });
    }
  };

  const onSelect = async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const selected = Array.from(input.files ?? []);
    // 같은 폴더를 다시 골라도 change가 오게 비운다.
    input.value = "";
    if (!selected.length) return;
    setStatus({ phase: "busy" });
    try {
      const loaded = await readLocalResultFolder(selected);
      if (!loaded.ok) setStatus({ phase: "error", message: loaded.message, details: loaded.details });
      else await apply(loaded);
    } catch (error) {
      setStatus({ phase: "error", message: "폴더를 읽지 못했어요.", details: [error instanceof Error ? error.message : String(error)] });
    }
  };

  return (
    <section aria-label="저장된 결과 폴더" className="grid gap-2 border-t border-tt-line pt-3">
      <h3 className="text-xs font-bold text-tt-ink-soft">저장된 결과 폴더 열기</h3>
      <p className="text-xs text-tt-ink-soft">로컬 factory-v2 작업 폴더를 고르면 AI 생성 없이 지금 편집 화면에 적용합니다.</p>
      <label className={`${buttonClass} cursor-pointer text-center focus-within:outline-2 focus-within:outline-tt-focus-ring`}>
        {status.phase === "busy" ? "읽는 중…" : "결과 폴더 선택"}
        <input type="file" multiple {...{ webkitdirectory: "" }} className="sr-only" data-testid="dev-result-folder-input" disabled={status.phase === "busy"} onChange={onSelect} />
      </label>
      {status.phase === "compare" ? (
        <div role="alert" className="grid gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs">
          <p className="font-semibold text-tt-ink">직접 수정한 항목이 있어요. 어떻게 적용할까요?</p>
          <div className="flex flex-wrap gap-1.5">
            <button type="button" className={buttonClass} onClick={() => void apply(status.loaded, [])}>내 수정 유지</button>
            <button type="button" className={buttonClass} onClick={() => void apply(status.loaded, allCanonicalRoles())}>결과로 덮어쓰기</button>
          </div>
        </div>
      ) : null}
      {status.phase === "done" ? <p role="status" className="break-all text-xs font-semibold text-tt-ink">{status.message}</p> : null}
      {status.phase === "error" ? (
        <div role="alert" className="grid gap-1 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs">
          <p className="font-semibold text-rose-600 dark:text-rose-400">{status.message}</p>
          {status.details.length ? (
            <ul className="grid gap-0.5 break-all text-tt-ink-soft">
              {status.details.map((detail, index) => <li key={index}>{detail}</li>)}
            </ul>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
