import type { ReactNode } from "react";

type Status = "pending" | "blocked" | "acquired" | string;

/** 편집기를 한 탭에서만 쓰도록 막는 화면. 막을 필요가 없으면(`acquired`) null이다. */
export function editorTabLockScreen(status: Status, isAdminMode: boolean, onLeave: () => void): ReactNode | null {
  if (status === "blocked") {
    return (
      <main className="grid min-h-[var(--tt-dvh)] place-items-center bg-tt-canvas p-5 text-tt-ink">
        <section className="w-full max-w-md rounded-[28px] border border-[#dbe3ed] bg-white p-6 text-center shadow-[0_24px_72px_rgba(15,23,42,0.12)]">
          <h1 className="text-xl font-black">다른 탭에서 편집 중입니다.</h1>
          <p className="mt-3 text-sm font-semibold leading-6 text-[#64748b]">
            작업 충돌을 막기 위해 편집기는 한 탭에서만 사용할 수 있습니다. 기존 편집 탭을 종료한 뒤 다시 열어 주세요.
          </p>
          <button type="button" className="mt-6 min-h-11 w-full rounded-xl bg-[#0f172a] px-4 text-sm font-black text-white" onClick={onLeave}>
            {isAdminMode ? "관리자 페이지로 돌아가기" : "템플릿 갤러리로 돌아가기"}
          </button>
        </section>
      </main>
    );
  }
  if (status === "pending") {
    return (
      <main className="grid min-h-[var(--tt-dvh)] place-items-center bg-tt-canvas p-5 text-tt-ink">
        <p className="text-sm font-bold text-[#64748b]">편집기를 준비하는 중입니다.</p>
      </main>
    );
  }
  return null;
}
