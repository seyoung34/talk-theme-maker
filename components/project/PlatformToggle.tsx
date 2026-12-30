import { PlatformIcon } from "@/components/common/PlatformIcon";
import { useId } from "react";
import * as Tooltip from "@radix-ui/react-tooltip";
import { SelectionIndicator } from "@/components/common/SelectionIndicator";
import type { PlatformSwitchBlock } from "@/lib/theme/role/editorState";
import type { ThemePlatform } from "@/lib/theme/types";

/** 전환이 막힌 이유 가운데 사용자에게 짧게 알려 줄 것. 나머지는 비활성만 한다. */
export const platformToggleHints: Partial<Record<PlatformSwitchBlock, string>> = {
  "system-template": "내 템플릿 저장 후 전환",
  "materialization-pending": "이미지 준비 중",
};

/**
 * 편집 플랫폼 토글. 값은 `useRoleEditorState().switchPlatform`이 투영 재선택으로 바꾼다 — 이 컴포넌트는 선택을 들고 있지 않다.
 * `blockReason`은 "반대 플랫폼으로 지금 전환할 수 있는가"의 판정(`getSwitchBlock`)이다. `null`이 아니면 비활성이다.
 */
export function PlatformToggle({ platform, blockReason = null, onChange }: {
  platform: ThemePlatform;
  blockReason?: PlatformSwitchBlock | null;
  size?: "default" | "touch";
  onChange: (platform: ThemePlatform) => void;
}) {
  const disabled = blockReason !== null;
  const hint = blockReason ? platformToggleHints[blockReason] : undefined;
  // 데스크톱 헤더와 모바일 액션바처럼 한 화면에 토글이 둘 렌더될 수 있어 인스턴스별로 유일한 id를 쓴다.
  const hintId = useId();
  return (
    <div className="inline-flex min-w-0 items-center gap-2" data-platform-toggle="">
      <Tooltip.Provider delayDuration={260}><div
        role="group"
        aria-label="편집 플랫폼"
        aria-describedby={hint ? hintId : undefined}
        className="tt-selection-group relative inline-flex shrink-0 rounded-full border border-tt-line bg-tt-surface-quiet p-0.5"
      >
        <SelectionIndicator activeKey={platform} className="rounded-full border border-tt-line bg-tt-surface shadow-sm" />
        {(["ios", "android"] as const).map((item) => (
          <Tooltip.Root key={item}><Tooltip.Trigger asChild>
          <button
            type="button"
            aria-label={item === "ios" ? "iOS" : "Android"}
            aria-pressed={platform === item}
            data-indicator-active={platform === item ? "" : undefined}
            disabled={disabled && platform !== item}
            aria-disabled={disabled && platform !== item ? true : undefined}
            onClick={() => { if (platform !== item && !disabled) onChange(item); }}
            className={`relative z-10 grid size-10 place-items-center rounded-full transition-colors motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tt-focus-ring disabled:cursor-not-allowed disabled:opacity-50 ${platform === item ? "text-tt-ink" : "text-tt-ink-soft hover:text-tt-ink"}`}
          >
            <PlatformIcon platform={item} />
          </button>
          </Tooltip.Trigger><Tooltip.Portal><Tooltip.Content side="bottom" sideOffset={8} className="radix-tooltip-content z-[80] rounded-lg border border-tt-line bg-tt-surface px-3 py-2 text-xs font-semibold text-tt-ink shadow-lg">{item === "ios" ? "iOS" : "Android"}</Tooltip.Content></Tooltip.Portal></Tooltip.Root>
        ))}
      </div></Tooltip.Provider>
      {hint ? <span id={hintId} role="status" className="min-w-0 truncate text-[11px] font-medium text-tt-ink-muted">{hint}</span> : null}
    </div>
  );
}
