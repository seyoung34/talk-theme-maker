"use client";

import type { UseAiJobReturn } from "@/components/project/hooks/useAiJob";
import {
  mapStepNameToKoreanLabel,
  summarizeJobProgress,
} from "@/lib/theme/engineResult/client";
import { Check, ChevronDown, Circle, Loader2, Minus, X } from "lucide-react";
import type { Dispatch, SetStateAction } from "react";

function renderStepIcon(status: string) {
  if (status === "running") return <Loader2 />;
  if (status === "succeeded") return <Check />;
  if (status === "skipped") return <Minus />;
  if (status === "failed" || status === "interrupted") return <X />;
  return <Circle />;
}

function getStepStatusLabel(status: string): string {
  if (status === "succeeded") return "완료";
  if (status === "running") return "진행 중";
  if (status === "skipped") return "건너뜀";
  if (status === "interrupted") return "중단";
  if (status === "failed") return "실패";
  return "대기";
}

const ACTIVE_SERVER_STATUSES = new Set(["created", "queued", "running"]);

type Props = {
  aiJob: UseAiJobReturn;
  stepsExpanded: boolean;
  setStepsExpanded: Dispatch<SetStateAction<boolean>>;
  stepsDetailsId: string;
};
export function AiGenerationProgress({ aiJob, stepsExpanded, setStepsExpanded, stepsDetailsId }: Props) {
  const { isGenerating, jobStatus, downloading, pollingJobId, cancel } = aiJob;
  const progressSummary = jobStatus ? summarizeJobProgress(jobStatus) : null;
  const failed = jobStatus?.status === "failed" || jobStatus?.status === "interrupted";
  const isServerConfirmed = Boolean(
    pollingJobId &&
      jobStatus &&
      jobStatus.id === pollingJobId &&
      !jobStatus.done &&
      ACTIVE_SERVER_STATUSES.has(jobStatus.status),
  );
  return <>
      {(isGenerating || jobStatus) && (
        <section className="tt-ai-agent" aria-label="생성 진행 상태">
          <button
            type="button"
            className="tt-ai-agent-heading"
            aria-expanded={stepsExpanded}
            aria-controls={stepsDetailsId}
            onClick={() => setStepsExpanded((prev) => !prev)}
          >
            <span className={`tt-ai-agent-spark ${isGenerating ? "is-active" : ""}`} aria-hidden="true">
              {isGenerating ? <Loader2 size={17} /> : failed ? <X size={17} className="text-red-600" /> : <Check size={17} />}
            </span>
            <span className="tt-ai-agent-heading-text">
              <strong aria-live="polite">
                {downloading ? "결과 파일 다운로드 중" : progressSummary?.text ?? "작업 요청 중"}
              </strong>
            </span>
            <ChevronDown className="tt-ai-agent-chevron" aria-hidden="true" />
          </button>

          {isGenerating && isServerConfirmed && (
            <p className="mt-2 text-xs text-tt-ink-soft" data-testid="ai-leave-safe-notice">
              서버에 접수됐어요 · 창을 나가도 생성은 계속돼요
            </p>
          )}

          <div
            id={stepsDetailsId}
            className="tt-ai-agent-details"
            data-expanded={stepsExpanded}
            inert={!stepsExpanded}
            aria-hidden={!stepsExpanded}
          >
            <div>
              {jobStatus && jobStatus.steps.length > 0 && (
                <ol className="tt-ai-agent-steps">
                  {jobStatus.steps.map((step, index) => (
                    <li key={`${step.name}-${index}`} data-status={step.status}>
                      <span className="tt-ai-agent-icon" aria-hidden="true">
                        {renderStepIcon(step.status)}
                      </span>
                      <span className="tt-ai-agent-label">{mapStepNameToKoreanLabel(step.name)}</span>
                      <span className="tt-ai-agent-status">{getStepStatusLabel(step.status)}</span>
                    </li>
                  ))}
                </ol>
              )}

              {(pollingJobId || downloading) && (
                <div className="mt-2.5 flex justify-end">
                  <button
                    type="button"
                    onClick={cancel}
                    className="min-h-9 rounded-lg px-2.5 py-1 text-xs font-semibold text-tt-ink-soft hover:text-tt-ink"
                  >
                    취소
                  </button>
                </div>
              )}
            </div>
          </div>
        </section>
      )}

  </>;
}
