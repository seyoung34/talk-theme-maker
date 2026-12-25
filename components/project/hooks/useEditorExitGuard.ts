"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { clearUrlAiJobId } from "@/components/project/aiJobUrl";

type ExitSaveState = "idle" | "saving" | "error";

type UseEditorExitGuardOptions = {
  router: ReturnType<typeof useRouter>;
  exitDestination: string;
  /** 저장·내보내기 등으로 이탈 전에 확인이 필요한 상태인지. */
  shouldConfirmExit: boolean;
  hasUnsavedChanges: boolean;
  flushAutosave: () => Promise<"saved" | "unchanged" | string>;
  blockWhileMaterializationPending: () => boolean;
  hasPendingMaterializationReads: () => boolean;
};

/**
 * `/edit`을 벗어나는 모든 경로(뒤로가기, 종료 확인, 헤더/액션바 종료 버튼, 탭 차단 화면)가 공유하는
 * 단일 출구와 popstate 가드.
 *
 * 그냥 `router.push(exitDestination)`을 부르면 popstate 가드가 쌓아 둔 히스토리 엔트리(또는
 * 그 아래 원래 `/edit` 진입 엔트리)가 스택에 그대로 남는다. 그러면 이탈 직후 뒤로가기를 한 번 더
 * 누르면 `/edit`으로 재진입한다 — 브라우저 뒤로가기뿐 아니라 버튼 클릭으로 바로 나가는 경로도
 * 가드 엔트리를 소비한 적이 없어서 같은 문제가 생긴다. `history.back()`으로 가드 엔트리를 실제로
 * 소비한 뒤에만 `replace`로 목적지로 이동해야 스택이 새지 않는다. `programmaticExitRef`로
 * `leaveEditor`가 유발한 popstate와 사용자가 실제로 누른 뒤로가기를 구분한다.
 */
export function useEditorExitGuard({
  router,
  exitDestination,
  shouldConfirmExit,
  hasUnsavedChanges,
  flushAutosave,
  blockWhileMaterializationPending,
  hasPendingMaterializationReads,
}: UseEditorExitGuardOptions) {
  const [exitConfirmOpen, setExitConfirmOpen] = useState(false);
  const [exitSaveState, setExitSaveState] = useState<ExitSaveState>("idle");
  const shouldConfirmExitRef = useRef(false);
  // leaveEditor()가 history.back()으로 유발한 popstate인지, 사용자가 실제로 누른 뒤로가기인지 구분한다.
  const programmaticExitRef = useRef(false);
  shouldConfirmExitRef.current = shouldConfirmExit;

  const leaveEditor = () => {
    if (blockWhileMaterializationPending()) return;
    if (typeof window === "undefined") {
      router.replace(exitDestination);
      return;
    }
    programmaticExitRef.current = true;
    window.history.back();
  };

  useEffect(() => {
    if (typeof window === "undefined") return;
    window.history.pushState({ kakaoThemeEditorExitGuard: true }, "", window.location.href);
    const handlePopState = () => {
      const wasProgrammaticExit = programmaticExitRef.current;
      programmaticExitRef.current = false;
      if (hasPendingMaterializationReads()) {
        // 뒤로가기는 이미 guard entry를 하나 소비했으므로 즉시 되살리고, 파일이 초안에 들어갈
        // 때까지는 이탈을 허용하지 않는다.
        window.history.pushState({ kakaoThemeEditorExitGuard: true }, "", window.location.href);
        blockWhileMaterializationPending();
        return;
      }
      if (wasProgrammaticExit || !shouldConfirmExitRef.current) {
        // leaveEditor()가 소비시킨 경우거나, 실제 뒤로가기인데 저장할 게 없는 경우 — 두 경우 모두
        // 가드 엔트리는 이미 소비됐으므로 새 엔트리를 추가하지 않는 replace로 목적지에 안착시킨다.
        router.replace(exitDestination);
        return;
      }
      // 저장할 내용이 있는 상태에서 사용자가 실제로 뒤로가기를 눌렀다. 가드를 다시 장전하고 확인창을 띄운다.
      // 가드 아래 엔트리의 주소에는 이미 연 `?aiJob`이 남아 있을 수 있다. 되살리면 새로고침이 AI 원본을 다시 연다.
      clearUrlAiJobId();
      window.history.pushState({ kakaoThemeEditorExitGuard: true }, "", window.location.href);
      setExitSaveState("idle");
      setExitConfirmOpen(true);
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, [blockWhileMaterializationPending, exitDestination, hasPendingMaterializationReads, router]);

  const navigateAfterExit = () => {
    setExitConfirmOpen(false);
    setExitSaveState("idle");
    leaveEditor();
  };
  const requestExit = () => {
    if (blockWhileMaterializationPending()) return;
    if (!shouldConfirmExitRef.current) {
      leaveEditor();
      return;
    }
    setExitSaveState("idle");
    setExitConfirmOpen(true);
  };
  const cancelExit = () => {
    setExitConfirmOpen(false);
    setExitSaveState("idle");
  };
  const confirmExit = async () => {
    if (blockWhileMaterializationPending()) return;
    if (!hasUnsavedChanges) {
      navigateAfterExit();
      return;
    }

    setExitSaveState("saving");
    const result = await flushAutosave();
    if (result === "saved" || result === "unchanged") {
      navigateAfterExit();
      return;
    }
    setExitSaveState("error");
  };

  return { exitConfirmOpen, exitSaveState, leaveEditor, requestExit, cancelExit, confirmExit, navigateAfterExit };
}
