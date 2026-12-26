"use client";
import { BillingLink } from "@/components/runtime/BillingLink";
import { buildTemplateHref } from "@/components/template/conceptHandoff";
import { trackAnalyticsEvent } from "@/lib/analytics/ga4";
import Link from "next/link";
import { AiBillingPopover } from "../AiBillingPopover";

import type { UseAiJobReturn } from "@/components/project/hooks/useAiJob";
import { MAX_REFERENCES } from "@/lib/theme/engineResult/referenceLimits";
import { AlertTriangle, ArrowUp, Loader2, Plus, RotateCcw, X } from "lucide-react";
import {
  type Dispatch,
  type SetStateAction,
  type ChangeEvent,
  type FormEvent,
  type KeyboardEvent
} from "react";

import type { AiSidePanelProps } from "../AiSidePanel";

type Props = Pick<AiSidePanelProps, "aiJob" | "aiProject" | "applying"> & {
  conceptId: string;
  concept: string;
  setConcept: Dispatch<SetStateAction<string>>;
  files: File[];
  setFiles: Dispatch<SetStateAction<File[]>>;
  previews: string[];
  handleSubmit: (event: FormEvent) => void;
  handlePickFiles: (event: ChangeEvent<HTMLInputElement>) => void;
  handleTextareaKeyDown: (event: KeyboardEvent<HTMLTextAreaElement>) => void;
  newGeneration: boolean;
  routing: boolean;
};
export function AiPromptComposer({ conceptId, concept, setConcept, files, setFiles, previews, handleSubmit, handlePickFiles, handleTextareaKeyDown, aiJob, aiProject, newGeneration, applying, routing }: Props) {
  const { config, isGenerating } = aiJob;
  const revision = Boolean(aiProject && !newGeneration);
  return <>
      <form onSubmit={handleSubmit} className="tt-ai-composer">
        {!revision && previews.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {previews.map((src, index) => (
              <figure
                key={src}
                className="relative size-12 overflow-hidden rounded-lg border border-tt-line bg-tt-surface"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={src} alt={files[index]?.name ?? "참조 사진"} className="size-full object-cover" />
                <button
                  type="button"
                  aria-label={`${files[index]?.name ?? "이미지"} 삭제`}
                  onClick={() => setFiles((prev) => prev.filter((_, itemIndex) => itemIndex !== index))}
                  className="absolute right-0.5 top-0.5 z-10 grid size-5 after:absolute after:left-1/2 after:top-1/2 after:-translate-x-1/2 after:-translate-y-1/2 after:size-11 after:content-[''] tt-ai-reference-remove place-items-center rounded-full bg-[#ef4444] text-white shadow-sm ring-2 ring-white transition hover:bg-[#dc2626] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ef4444]"
                >
                  <X size={10} aria-hidden="true" />
                </button>
              </figure>
            ))}
          </div>
        )}

        <div className="tt-ai-composer-bar">
          {!revision && <label className="tt-ai-composer-attach tt-press" title="참고 사진 첨부">
            <Plus size={16} aria-hidden="true" />
            <input type="file" aria-label="참고 사진 첨부" accept="image/png,image/jpeg,image/webp" multiple
              disabled={files.length >= MAX_REFERENCES} onChange={handlePickFiles} className="sr-only" />
          </label>}
          <textarea
            id={conceptId}
            aria-label="테마 컨셉"
            value={concept}
            ref={(element) => { if (element && !concept) element.style.height = "auto"; }}
            onChange={(event) => {
              setConcept(event.target.value);
              event.target.style.height = "auto";
              event.target.style.height = `${Math.min(event.target.scrollHeight, 180)}px`;
            }}
            onKeyDown={handleTextareaKeyDown}
            rows={1}
            maxLength={500}
            placeholder={revision ? "무엇을 바꿀까요?" : "어떤 테마를 만들까요?"}
          />
          <AiBillingPopover billing={config?.billing} revision={Boolean(aiProject && !newGeneration)} />
          <button
            type="submit"
            aria-label={revision ? "수정 요청" : "생성 요청"}
            title={revision ? "수정 요청" : "생성 요청"}
            aria-busy={isGenerating}
            disabled={(revision && aiProject?.revisionDisabled) || !concept.trim() || isGenerating || aiJob.restoring || applying || routing || ["asking", "running", "downloading", "staged"].includes(aiJob.revisionPhase.phase)}
            className="tt-ai-composer-go tt-press"
          >
            {isGenerating ? (
              <Loader2 className="tt-ai-spinner" aria-hidden="true" />
            ) : (
              <ArrowUp aria-hidden="true" />
            )}
          </button>
        </div>

      </form>

  </>;
}
export function AiPromptError({ aiJob, handleRetry }: { aiJob: UseAiJobReturn; handleRetry: () => void }) {
  const { error, canRetry, isGenerating } = aiJob;
  const safety = aiJob.generationFailure?.kind === "safety";
  return <>
      {error && (
        <div role="alert" className="tt-ai-reply tt-ai-issue-reply">
          <div className="flex items-start gap-2">
            <AlertTriangle size={14} className="mt-0.5 shrink-0 text-tt-ink" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <strong>요청을 완료하지 못했어요</strong>
              <p>{error}</p>
              {aiJob.generationFailure?.status === 402 && <BillingLink href="/credits" target="_blank" rel="noopener noreferrer">크레딧 충전하기</BillingLink>}
              {aiJob.generationFailure && !isGenerating && <div>
                <p>{safety ? "저작권이나 안전 정책 때문에 AI가 생성을 거절했을 수 있어요. 다른 캐릭터나 설명으로 다시 시도하거나, 템플릿을 직접 편집해 원하는 이미지로 꾸며 보세요." : aiJob.generationFailure.kind === "paused" ? "잠시 후 다시 시도하세요." : "비슷한 분위기의 템플릿으로 바로 시작할 수도 있어요."}</p>
                <Link
                  className="tt-press mt-2 inline-flex min-h-9 items-center rounded-full border border-tt-line-strong bg-tt-surface px-3 text-xs font-semibold text-tt-ink no-underline hover:bg-tt-surface-quiet"
                  href={buildTemplateHref(aiJob.submittedRequest?.concept, { safety })}
                  onClick={() => trackAnalyticsEvent("ai_failure_template_clicked", { failure_kind: aiJob.generationFailure!.kind })}
                >템플릿 둘러보기</Link>
              </div>}
              {canRetry && aiJob.generationFailure && !safety && !isGenerating && (
                <button
                  type="button"
                  onClick={handleRetry}
                  className="tt-press mt-2 inline-flex min-h-9 items-center gap-1 rounded-full border border-tt-line-strong bg-tt-surface px-2.5 py-1 text-[11px] font-semibold text-tt-ink hover:bg-tt-surface-quiet"
                >
                  <RotateCcw size={12} aria-hidden="true" />
                  <span>재시도</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

  </>;
}
