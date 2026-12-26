"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { clearUrlAiJobId } from "@/components/project/aiJobUrl";

type ExitSaveState = "idle" | "saving" | "error";

type UseEditorExitGuardOptions = {
  router: ReturnType<typeof useRouter>;
  exitDestination: string;
  /** 저장으로 해결되지 않아 반드시 물어야 하는 상태인지(내보내는 중, 자동 저장이 없는 관리자 편집). */
  forceConfirm: boolean;
  /** 지금 초안이 이미 저장돼 있어 묻지 않고 나가도 되는지. */
  autosaveSettled: boolean;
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
  forceConfirm,
  autosaveSettled,
  hasUnsavedChanges,
  flushAutosave,
  blockWhileMaterializationPending,
  hasPendingMaterializationReads,
}: UseEditorExitGuardOptions) {
  const [exitConfirmOpen, setExitConfirmOpen] = useState(false);
  const [exitSaveState, setExitSaveState] = useState<ExitSaveState>("idle");
  // 저장을 기다리는 동안 다시 누른 종료·뒤로가기는 무시한다.
  const flushingRef = useRef(false);
  // leaveEditor()가 history.back()으로 유발한 popstate인지, 사용자가 실제로 누른 뒤로가기인지 구분한다.
  const programmaticExitRef = useRef(false);

  const leaveEditor = () => {
    if (blockWhileMaterializationPending()) return;
    if (typeof window === "undefined") {
      router.replace(exitDestination);
      return;
    }
    programmaticExitRef.current = true;
    window.history.back();
  };

  const canLeaveNow = !forceConfirm && autosaveSettled;
  const openConfirm = (state: ExitSaveState) => {
    setExitSaveState(state);
    setExitConfirmOpen(true);
  };

  /** 저장하고 나간다. 저장이 끝난 작업을 두고 "종료할까요?"를 묻지 않고, 저장하지 못했을 때만 멈춰서 알린다. */
  const attemptExit = async () => {
    if (forceConfirm) { openConfirm("idle"); return; }
    if (canLeaveNow) { leaveEditor(); return; }
    if (flushingRef.current) return;
    flushingRef.current = true;
    let result: string;
    try {
      result = await flushAutosave();
      // 저장하는 사이에 들어온 편집까지 담는다. 없으면 "unchanged"다.
      if (result === "saved") result = await flushAutosave();
    } catch (error) {
      console.error(error);
      result = "failed";
    } finally {
      flushingRef.current = false;
    }
    const safe = result === "saved" || result === "unchanged" || (result === "unavailable" && !hasUnsavedChanges);
    if (safe) leaveEditor();
    else openConfirm("error");
  };
  // popstate 리스너는 한 번만 걸고 최신 상태를 읽는다(다시 걸면 가드 엔트리가 또 쌓인다).
  const latestRef = useRef({ canLeaveNow, attemptExit });
  latestRef.current = { canLeaveNow, attemptExit };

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
      if (wasProgrammaticExit || latestRef.current.canLeaveNow) {
        // leaveEditor()가 소비시킨 경우거나, 실제 뒤로가기인데 저장할 게 없는 경우 — 두 경우 모두
        // 가드 엔트리는 이미 소비됐으므로 새 엔트리를 추가하지 않는 replace로 목적지에 안착시킨다.
        router.replace(exitDestination);
        return;
      }
      // 저장이 끝나지 않은 상태에서 사용자가 실제로 뒤로가기를 눌렀다. 가드를 다시 장전하고 저장한 뒤 나간다.
      // 가드 아래 엔트리의 주소에는 이미 연 `?aiJob`이 남아 있을 수 있다. 되살리면 새로고침이 AI 원본을 다시 연다.
      clearUrlAiJobId();
      window.history.pushState({ kakaoThemeEditorExitGuard: true }, "", window.location.href);
      void latestRef.current.attemptExit();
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
    void attemptExit();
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
