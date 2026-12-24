import type { AiJobProgressSnapshot } from "@/components/project/hooks/useAiJob";

/**
 * 모바일에서 진행 중인 AI 작업만 알리는 한 줄.
 * 미리보기 위에 겹치지 않도록 흐름 안에 두며, 끝난 상태(결과 준비됨 등)는 AI 버튼 배지와 패널이 알린다.
 */
export function MobileGenerationStatus({ progress }: { progress: AiJobProgressSnapshot }) {
  if (!progress.busy || !progress.text) return null;
  return (
    <div className="flex shrink-0 flex-col items-center gap-1 px-16 py-1 text-center text-tt-ink" role="status">
      <span className="tt-header-generation-text truncate">{progress.text}</span>
      <span className="tt-header-generation-track" role="progressbar" aria-label={progress.text}><span className="tt-header-generation-bar" /></span>
    </div>
  );
}
