"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import type { ThemeDraft } from "@/lib/theme/project/draft";
import {
  getPlatformSwitchBlock,
  reselectPlatform,
  type PlatformSwitchBlock,
  type PlatformSwitchContext,
} from "@/lib/theme/role/editorState";
import { liftDraftIncremental, type LiftCache } from "@/lib/theme/role/incrementalLift";
import { liftDraftFromPlatform, type RoleDraft } from "@/lib/theme/role/projection";
import type { ThemePlatform } from "@/lib/theme/types";

/**
 * 편집기 상태의 정본 `RoleDraft`와 플랫폼 전환 (role 모델 단계 2b-2a).
 *
 * **상태 모델.** 화면·미리보기·내보내기가 쓰는 `draft`(슬롯 키 `ThemeDraft`)는 `useThemeDraft` reducer가 그대로 들고 있다.
 * 이 훅이 그 위에 정본을 얹는다.
 *
 *   roleDraft = lift(draft, platform, base = seed)
 *
 * `seed`는 "활성 플랫폼 밖(숨겨진 role)의 값을 어디서 가져오는가"를 정하는 스냅샷이다. 불러오기·새로 시작·플랫폼 전환에서만 바뀌고,
 * 편집은 활성 플랫폼 role만 바꾸므로 편집마다 `seed`를 갱신할 필요가 없다. 그래서 reducer와 컴포넌트 API는 그대로이고,
 * 정본은 렌더마다 `draft`가 바뀐 때만 다시 계산된다(`useMemo`).
 *
 * 플랫폼 전환은 `platformDrafts` 같은 값 복제가 아니라 **투영 재선택**이다: 지금 뷰를 정본에 반영하고(`lift`), 그 정본을 다음 플랫폼으로
 * 투영해(`project`) 뷰를 바꾼다. 값은 늘거나 줄지 않는다.
 *
 * `enabled`가 꺼져 있으면(읽기 플래그 기본값) `roleDraft`는 `undefined`이고 전환은 항상 거부된다. 나머지 동작은 이 훅이 없을 때와 같다.
 */

export type PlatformSwitchResult = { ok: true } | { ok: false; reason: PlatformSwitchBlock };

export type RoleEditorSwitchGuard = Pick<PlatformSwitchContext, "ready" | "activeSystemTemplate" | "activeUserTemplate" | "roleMerged">;

type UseRoleEditorStateOptions = {
  enabled: boolean;
  platform: ThemePlatform;
  setPlatform: (platform: ThemePlatform) => void;
  draft: ThemeDraft;
  /** 렌더를 기다리지 않는 최신 초안(`useThemeDraft().getDraft`). */
  getDraft: () => ThemeDraft;
  replaceDraft: (draft: ThemeDraft) => void;
  /** 전환을 막거나 허용하는 편집기 상태. */
  guard: RoleEditorSwitchGuard;
  /**
   * 저장·내보내기·저장 대화상자가 진행 중인가. 저장·내보내기 훅은 이 훅보다 뒤에 선언되어(서로 순환 의존) 값이 아니라 콜백으로 받는다.
   * 부작용 없는 판정이어야 한다.
   */
  isBusy?: (fromExport?: boolean) => boolean;
  /** 선택한 이미지를 초안에 넣는 중인가. 부작용 없는 판정이어야 한다. */
  isMaterializationPending?: () => boolean;
  /** 전환이 막혔을 때(안내 표시용). 상태는 바뀌지 않는다. */
  onSwitchBlocked?: (reason: PlatformSwitchBlock) => void;
  /** 전환이 끝난 뒤 화면 상태(선택 슬롯, 열린 시트 등)를 정리한다. */
  onPlatformSwitched?: (next: ThemePlatform) => void;
  /** 슬롯이 바뀌어도 후보 선택을 기본값으로 되돌리지 않게 한다(`ProjectImporterClient`의 슬롯 변경 effect). */
};

export function useRoleEditorState({
  enabled,
  platform,
  setPlatform,
  draft,
  getDraft,
  replaceDraft,
  guard,
  isBusy,
  isMaterializationPending,
  onSwitchBlocked,
  onPlatformSwitched,
}: UseRoleEditorStateOptions) {
  const [seed, setSeed] = useState<RoleDraft | undefined>(undefined);
  // 전환·새로 시작처럼 렌더 전에 곧바로 다음 값을 읽는 곳을 위한 사본.
  const seedRef = useRef<RoleDraft | undefined>(seed);

  /** 정본을 통째로 바꾼다(불러오기·새로 시작). 뷰(`draft`)는 호출자가 `replaceDraft`로 같은 시점에 넣는다. `undefined`는 비운다. */
  const seedRoleDraft = useCallback((next: RoleDraft | undefined) => {
    seedRef.current = next;
    setSeed(next);
  }, []);

  // 색상 드래그처럼 프레임 단위로 들어오는 편집마다 전체 role을 다시 lift하지 않도록, 참조가 바뀐 bucket만 다시 lift한다.
  // 캐시는 최적화일 뿐이라 결과는 `liftDraftFromPlatform`과 같다(`incrementalLift.test.ts`). 렌더 중 갱신해도 같은 입력이면 같은 결과다.
  const liftCacheRef = useRef<LiftCache | undefined>(undefined);
  const roleDraft = useMemo(() => {
    if (!enabled) return undefined;
    const next = liftDraftIncremental(liftCacheRef.current, draft, platform, seed);
    liftCacheRef.current = next;
    return next.output;
  }, [draft, enabled, platform, seed]);

  /**
   * 지금 이 순간의 정본. 저장 직전처럼 상태 갱신을 기다릴 수 없는 곳에서 쓴다.
   * `overrides`는 뷰 일부를 바꿔 반영한다(예: 저장 직전에 수화한 업로드).
   */
  const getRoleDraft = useCallback(
    (overrides?: Partial<ThemeDraft>): RoleDraft | undefined =>
      enabled ? liftDraftFromPlatform({ ...getDraft(), ...overrides }, platform, seedRef.current).draft : undefined,
    [enabled, getDraft, platform],
  );

  const { ready, activeSystemTemplate, activeUserTemplate, roleMerged } = guard;
  const getSwitchBlock = useCallback(
    (next: ThemePlatform, fromExport = false): PlatformSwitchBlock | null =>
      getPlatformSwitchBlock({
        enabled,
        current: platform,
        next,
        ready,
        activeSystemTemplate,
        activeUserTemplate,
        roleMerged,
        busy: isBusy?.(fromExport) ?? false,
        materializationPending: isMaterializationPending?.() ?? false,
      }),
    [activeSystemTemplate, activeUserTemplate, enabled, isBusy, isMaterializationPending, platform, ready, roleMerged],
  );

  const switchPlatform = useCallback(
    (next: ThemePlatform, fromExport = false): PlatformSwitchResult => {
      const reason = getSwitchBlock(next, fromExport);
      if (reason) {
        // 같은 플랫폼을 다시 고른 것은 거부가 아니라 아무 일도 없는 것이다. 안내하지 않는다.
        if (reason !== "same-platform" && reason !== "disabled") onSwitchBlocked?.(reason);
        return { ok: false, reason };
      }
      const switched = reselectPlatform({ view: getDraft(), platform, next, base: seedRef.current });
      seedRef.current = switched.roleDraft;
      setSeed(switched.roleDraft);
      // 슬롯 목록이 바뀌어도 후보 선택을 기본값으로 되돌리지 않는다. 선택은 정본에서 투영한 값이다.
      replaceDraft(switched.view);
      setPlatform(next);
      onPlatformSwitched?.(next);
      return { ok: true };
    },
    [getDraft, getSwitchBlock, onPlatformSwitched, onSwitchBlocked, platform, replaceDraft, setPlatform],
  );

  return { roleDraft, seedRoleDraft, getRoleDraft, getSwitchBlock, switchPlatform };
}
