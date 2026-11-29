"use client";

import { useEffect, useRef } from "react";
import type { PlatformSwitchResult } from "@/components/project/hooks/useRoleEditorState";
import type { PlatformSwitchBlock } from "@/lib/theme/role/editorState";
import type { RoleDraft } from "@/lib/theme/role/projection";
import type { ThemeDraft } from "@/lib/theme/project/draft";
import { getThemeSlots } from "@/lib/theme/templates";
import type { ThemePlatform } from "@/lib/theme/types";

/**
 * e2e 전용 개발 손잡이 (role 모델 단계 2b-2a). 플랫폼 토글 UI(2b-2b)가 생기기 전에 전환 상태·로직을 브라우저에서 검증하는 데만 쓴다.
 *
 * `NEXT_PUBLIC_E2E_EDITOR_DEBUG=1`로 **빌드한** 번들에서만 `window.__editorDebug`를 붙인다. `playwright.config.ts`만 이 값을 켠다.
 * 값이 없으면 effect가 곧바로 끝나 아무것도 노출하지 않는다.
 */

export type EditorDebugHandle = {
  getPlatform: () => ThemePlatform;
  getSwitchBlock: (next: ThemePlatform) => PlatformSwitchBlock | null;
  switchPlatform: (next: ThemePlatform) => PlatformSwitchResult;
  /** 활성 플랫폼에 슬롯이 있는 색 role의 값을 정한다(편집 UI를 거치지 않는 e2e 입력). 슬롯이 없으면 false. */
  setColorByRole: (role: string, value: string) => boolean;
  /** 정본 요약. 값 자체가 아니라 role 키 목록과 개수만 돌려준다(이미지 바이트·File은 직렬화하지 않는다). */
  snapshot: () => {
    platform: ThemePlatform;
    roleDraft: null | { colors: Record<string, string | undefined>; uploadRoles: string[]; selectionRoles: number };
  };
};

declare global {
  interface Window {
    __editorDebug?: EditorDebugHandle;
  }
}

type Options = {
  platform: ThemePlatform;
  roleDraft: RoleDraft | undefined;
  getRoleDraft: (overrides?: Partial<ThemeDraft>) => RoleDraft | undefined;
  getSwitchBlock: (next: ThemePlatform) => PlatformSwitchBlock | null;
  switchPlatform: (next: ThemePlatform) => PlatformSwitchResult;
  setColors: (updater: (colors: Record<string, string | undefined>) => Record<string, string | undefined>) => void;
};

export function useEditorDebugHandle(options: Options) {
  const latest = useRef(options);
  latest.current = options;

  useEffect(() => {
    if (process.env.NEXT_PUBLIC_E2E_EDITOR_DEBUG !== "1") return;
    const handle: EditorDebugHandle = {
      getPlatform: () => latest.current.platform,
      getSwitchBlock: (next) => latest.current.getSwitchBlock(next),
      switchPlatform: (next) => latest.current.switchPlatform(next),
      setColorByRole: (role, value) => {
        const slot = getThemeSlots(latest.current.platform).find((candidate) => candidate.role === role && candidate.kind === "color");
        if (!slot) return false;
        latest.current.setColors((colors) => ({ ...colors, [slot.id]: value }));
        return true;
      },
      snapshot: () => {
        const roleDraft = latest.current.getRoleDraft();
        return {
          platform: latest.current.platform,
          roleDraft: roleDraft
            ? {
                colors: { ...roleDraft.colors },
                uploadRoles: Object.keys(roleDraft.uploads).filter((role) => (roleDraft.uploads as Record<string, unknown[] | undefined>)[role]?.length),
                selectionRoles: Object.keys(roleDraft.selections).length,
              }
            : null,
        };
      },
    };
    window.__editorDebug = handle;
    return () => {
      if (window.__editorDebug === handle) delete window.__editorDebug;
    };
  }, []);
}
