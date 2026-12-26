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
  /** 부르는 순간의 초안이 이미 저장돼 있고 쓰는 중인 저장도 없는지. */
  isAutosaveSettled: () => boolean;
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
  isAutosaveSettled,
  flushAutosave,
  blockWhileMaterializationPending,
  hasPendingMaterializationReads,
}: UseEditorExitGuardOptions) {
  const [exitConfirmOpen, setExitConfirmOpen] = useState(false);
  const [exitSaveState, setExitSaveState] = useState<ExitSaveState>("idle");
  // 저장을 기다리는 동안 다시 누른 종료·뒤로가기는 무시한다.
  const flushingRef = useRef(false);
  // leaveEditor()가 history.back()으로 유발한 popstate면 값이 있다. 뒤로가기가 처리되는 사이에 조건이 깨졌는지 이 함수로 한 번 더 본다.
  const programmaticExitRef = useRef<(() => boolean) | null>(null);

  // 저장을 기다린 뒤에는 그 사이의 편집·내보내기 시작이 렌더에 반영된 다음에 판단해야 한다.
  const [renderRequest, setRenderRequest] = useState(0);
  const renderWaitersRef = useRef<(() => void)[]>([]);
  useEffect(() => {
    for (const resolve of renderWaitersRef.current.splice(0)) resolve();
  }, [renderRequest]);
  const waitForLatestRender = () => new Promise<void>((resolve) => {
    renderWaitersRef.current.push(resolve);
    setRenderRequest((count) => count + 1);
  });

  const leaveWhen = (canStillLeave: () => boolean) => {
    if (latestRef.current.blockWhileMaterializationPending()) return;
    if (typeof window === "undefined") {
      router.replace(exitDestination);
      return;
    }
    programmaticExitRef.current = canStillLeave;
    window.history.back();
  };
  /** 확인이 끝났거나 저장할 것이 없는 화면에서 바로 나간다. */
  const leaveEditor = () => leaveWhen(() => true);

  const openConfirm = (state: ExitSaveState) => {
    setExitSaveState(state);
    setExitConfirmOpen(true);
  };

  /** 저장하고 최신 렌더까지 기다린다. 저장하는 사이에 들어온 편집은 한 번 더 저장하고, 그 뒤에도 바뀌면 호출부가 멈춘다. */
  const flushLatest = async () => {
    let result = "unchanged";
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        result = await flushAutosaveLatest();
      } catch (error) {
        console.error(error);
        result = "failed";
      }
      await waitForLatestRender();
      if (latestRef.current.isAutosaveSettled() || (result !== "saved" && result !== "unchanged")) break;
    }
    return result;
  };
  const flushAutosaveLatest = () => latestRef.current.flushAutosave();
  const canLeaveNow = () => !latestRef.current.forceConfirm && latestRef.current.isAutosaveSettled();

  /** 저장하고 나간다. 저장이 끝난 작업을 두고 "종료할까요?"를 묻지 않고, 저장하지 못했을 때만 멈춰서 알린다. */
  const attemptExit = async () => {
    if (latestRef.current.forceConfirm) { openConfirm("idle"); return; }
    if (canLeaveNow()) { leaveWhen(canLeaveNow); return; }
    if (flushingRef.current) return;
    flushingRef.current = true;
    let result: string;
    try {
      result = await flushLatest();
    } finally {
      flushingRef.current = false;
    }
    if (latestRef.current.blockWhileMaterializationPending()) return;
    if (canLeaveNow()) { leaveWhen(canLeaveNow); return; }
    // 저장은 됐지만 그 사이 내보내기가 시작됐거나 편집이 이어지고 있으면 오류가 아니라 종료할지 다시 묻는다.
    openConfirm(latestRef.current.forceConfirm || result === "saved" || result === "unchanged" ? "idle" : "error");
  };
  // popstate 리스너와 저장을 기다리던 종료가 최신 상태를 읽는다(리스너를 다시 걸면 가드 엔트리가 또 쌓인다).
  const latestRef = useRef({ forceConfirm, isAutosaveSettled, flushAutosave, blockWhileMaterializationPending, attemptExit });
  latestRef.current = { forceConfirm, isAutosaveSettled, flushAutosave, blockWhileMaterializationPending, attemptExit };

  useEffect(() => {
    if (typeof window === "undefined") return;
    window.history.pushState({ kakaoThemeEditorExitGuard: true }, "", window.location.href);
    const handlePopState = () => {
      const canLeave = programmaticExitRef.current ?? (() => !latestRef.current.forceConfirm && latestRef.current.isAutosaveSettled());
      programmaticExitRef.current = null;
      if (hasPendingMaterializationReads()) {
        // 뒤로가기는 이미 guard entry를 하나 소비했으므로 즉시 되살리고, 파일이 초안에 들어갈
        // 때까지는 이탈을 허용하지 않는다.
        window.history.pushState({ kakaoThemeEditorExitGuard: true }, "", window.location.href);
        blockWhileMaterializationPending();
        return;
      }
      if (canLeave()) {
        // leaveEditor()가 소비시킨 경우거나, 실제 뒤로가기인데 저장할 게 없는 경우 — 두 경우 모두
        // 가드 엔트리는 이미 소비됐으므로 새 엔트리를 추가하지 않는 replace로 목적지에 안착시킨다.
        router.replace(exitDestination);
        return;
      }
      // 저장이 끝나지 않은 상태에서 뒤로가기를 눌렀거나, 나가려는 사이에 새 편집·내보내기가 생겼다. 가드를 다시 장전하고 저장부터 한다.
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
    if (latestRef.current.blockWhileMaterializationPending()) return;
    void attemptExit();
  };
  const cancelExit = () => {
    setExitConfirmOpen(false);
    setExitSaveState("idle");
  };
  const confirmExit = async () => {
    if (latestRef.current.blockWhileMaterializationPending()) return;
    // 사용자는 지금 화면에 적힌 이유까지만 동의했다. 기다리는 사이 새로 시작된 내보내기는 다시 묻는다.
    const acceptedForce = latestRef.current.forceConfirm;
    const canLeave = () => (acceptedForce || !latestRef.current.forceConfirm) && latestRef.current.isAutosaveSettled();
    let result = "unchanged";
    if (!canLeave()) {
      setExitSaveState("saving");
      result = await flushLatest();
    }
    if (latestRef.current.blockWhileMaterializationPending()) { setExitSaveState("idle"); return; }
    if (canLeave()) {
      cancelExit();
      leaveWhen(canLeave);
      return;
    }
    setExitSaveState(result === "saved" || result === "unchanged" ? "idle" : "error");
  };

  return { exitConfirmOpen, exitSaveState, leaveEditor, requestExit, cancelExit, confirmExit, navigateAfterExit };
}
