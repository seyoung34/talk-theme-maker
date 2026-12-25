"use client";

import { useAppChannel } from "@/components/runtime/AppChannelProvider";
import { appThemeFileNotice } from "@/lib/runtime/appChannel";

/** 앱 고객지원에만 두는 파일 수령 설명. 링크와 다운로드 버튼은 넣지 않는다. */
export function AppThemeFileNotice() {
  const { isAndroidPlayApp } = useAppChannel();
  if (!isAndroidPlayApp) return null;
  return (
    <section className="mt-4 rounded-[18px] border border-tt-line bg-tt-surface p-5" aria-labelledby="app-theme-file-title">
      <h2 id="app-theme-file-title" className="text-lg font-bold">저장한 테마 파일</h2>
      <p className="mt-2 text-sm leading-7 text-tt-ink-soft">{appThemeFileNotice}</p>
    </section>
  );
}
