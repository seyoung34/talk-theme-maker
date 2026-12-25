import { createClient } from "@/lib/supabase/client";
import { hasSupabaseBrowserConfig } from "@/lib/supabase/config";
import type { PreparedPreviewSlots } from "@/components/project/previewSlotHydration";
import type { PreviewScreenId } from "@/lib/theme/systemTemplates/previewScreenData";
import type { SystemTemplateMetadataRecord } from "@/lib/theme/systemTemplates/types";
import type { ThemeStartPayload } from "@/lib/theme/templates";
import type { ThemePlatform } from "@/lib/theme/types";
import type { UserTemplateRecord } from "@/lib/theme/userTemplates";

/**
 * `/template`에서 시작한 템플릿의 준비물을 `/edit`에 넘기는 탭 내 메모리 저장소. 항상 1건만 둔다.
 *
 * 최적화일 뿐 정본이 아니다. 새로고침·다른 탭·만료·대상 불일치·인증 변경이면 `null`을 돌려주고,
 * 편집기는 기존 저장소 경로로 연다. File·Promise·서명 URL은 여기에만 있고 저장소에 쓰지 않는다.
 */
export const templateStartHandoffTtlMs = 30_000;

/** 확정 직후 편집기의 effect가 같은 File의 URL을 획득할 때까지 갤러리 쪽 참조를 남겨 두는 시간. */
const committedReleaseDelayMs = 5_000;

export type TemplateStartTarget = {
  mode: "user" | "admin";
  baseTemplateId: string;
  /** 실제로 여는 플랫폼. */
  platform: ThemePlatform;
  /** 사용자가 고른 플랫폼. 해당 variant가 없으면 실제 플랫폼과 다르다. */
  preferredPlatform?: ThemePlatform;
  systemTemplateId?: string;
  systemTemplateBundleId?: string;
  userTemplateId?: string;
  /** 갤러리가 본 레코드의 `updatedAt`. 편집기가 저장본과 대조한다. */
  revision?: number;
};

export type PreparedSystemTemplate = { record: SystemTemplateMetadataRecord; slots: PreparedPreviewSlots };

export type TemplateStartResources = {
  /** 진행 중일 수 있다. 실패하면 `null`로 끝나고 던지지 않는다. */
  system?: Promise<PreparedSystemTemplate | null>;
  /** IndexedDB에서 읽은 원본. 미리보기용으로 가공한 사본이 아니다. */
  userRecord?: UserTemplateRecord;
  release?: () => void;
};

export type ClaimedTemplateStart = {
  resources: TemplateStartResources;
  revision?: number;
  screenId?: PreviewScreenId;
  /** 준비물을 기다리는 동안 계정이 바뀌었는가. 바뀌었으면 쓰지 않는다. */
  isRevoked: () => boolean;
};

type Entry = {
  target: TemplateStartTarget;
  resources: TemplateStartResources;
  /** 시작을 확정하기 전(예열만 한 상태)에는 없다. */
  id?: string;
  screenId?: PreviewScreenId;
  createdAt: number;
  claimed: boolean;
  dropped: boolean;
  timer?: ReturnType<typeof setTimeout>;
  stopAuthWatch?: () => void;
};

let current: Entry | null = null;

const targetKeys = ["mode", "baseTemplateId", "platform", "preferredPlatform", "systemTemplateId", "systemTemplateBundleId", "userTemplateId", "revision"] as const;

const isExpired = (entry: Entry) => Date.now() - entry.createdAt >= templateStartHandoffTtlMs;

function detach(entry: Entry) {
  if (entry.timer) clearTimeout(entry.timer);
  entry.stopAuthWatch?.();
  if (current === entry) current = null;
}

function drop(entry: Entry) {
  if (entry.dropped) return;
  entry.dropped = true;
  detach(entry);
  entry.resources.release?.();
}

function restartTtl(entry: Entry) {
  if (entry.timer) clearTimeout(entry.timer);
  entry.createdAt = Date.now();
  entry.timer = setTimeout(() => {
    // 편집기가 이미 쓰고 있으면 느린 다운로드를 끊지 않는다. 편집기가 놓을 때 정리한다.
    if (!entry.claimed) drop(entry);
  }, templateStartHandoffTtlMs);
}

/** 로그아웃하거나 다른 계정으로 바뀌면 한 번 알린다. 같은 사용자의 토큰 갱신은 무시한다. 돌려준 함수로 감시를 끝낸다. */
export function watchAuthChange(onChange: () => void): (() => void) | undefined {
  if (!hasSupabaseBrowserConfig()) return undefined;
  try {
    let known = false;
    let changed = false;
    let userId: string | undefined;
    const { data } = createClient().auth.onAuthStateChange((event, session) => {
      if (changed) return;
      const nextUserId = session?.user?.id;
      if (event === "SIGNED_OUT" || (known && nextUserId !== userId)) {
        changed = true;
        onChange();
        return;
      }
      known = true;
      userId = nextUserId;
    });
    return () => data.subscription.unsubscribe();
  } catch (error) {
    console.warn("Template start could not watch auth changes.", error);
    return undefined;
  }
}

/**
 * 대상의 준비를 시작한다. 같은 대상이 이미 준비 중이면 그대로 둔다(focus → pointerdown → click이 이어서 부른다).
 * `load`가 받는 `isWanted`는 이 준비물이 폐기됐는지 알려 준다. 폐기 뒤에 새 다운로드를 시작하지 않는 데 쓴다.
 */
export function prepareTemplateStart(target: TemplateStartTarget, load: (isWanted: () => boolean) => TemplateStartResources): void {
  ensureEntry(target, load);
}

function ensureEntry(target: TemplateStartTarget, load: (isWanted: () => boolean) => TemplateStartResources): Entry {
  if (current && !isExpired(current) && targetKeys.every((key) => current?.target[key] === target[key])) return current;
  if (current) drop(current);
  const entry: Entry = { target, resources: {}, createdAt: Date.now(), claimed: false, dropped: false };
  current = entry;
  entry.resources = load(() => !entry.dropped);
  entry.stopAuthWatch = watchAuthChange(() => drop(entry));
  restartTtl(entry);
  return entry;
}

/** 새 시작을 확정하고 일회성 ID를 만든다. 더블 클릭은 같은 ID를 돌려받는다. */
export function createTemplateStartHandoff(
  target: TemplateStartTarget,
  load: (isWanted: () => boolean) => TemplateStartResources,
  screenId?: PreviewScreenId,
): string {
  const entry = ensureEntry(target, load);
  if (entry.id) return entry.id;
  entry.id = typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
  entry.screenId = screenId;
  restartTtl(entry);
  return entry.id;
}

/** 시작하지 않고 모달을 닫거나 갤러리를 떠날 때 예열만 정리한다. 이미 시작한 요청은 건드리지 않는다. */
export function discardPreparedTemplateStart(): void {
  if (current && !current.id) drop(current);
}

/**
 * 편집기가 요청을 대조해 준비물을 빌린다. `commitTemplateStartHandoff` 전에는 같은 ID로 다시 빌릴 수 있어
 * Strict Mode의 effect 재실행이 같은 Promise를 쓴다.
 */
export function claimTemplateStartHandoff(id: string, mode: "user" | "admin", payload: ThemeStartPayload): ClaimedTemplateStart | null {
  const entry = current;
  if (!entry || entry.id !== id) return null;
  const { target } = entry;
  const matches = target.mode === mode
    && target.baseTemplateId === payload.templateId
    && target.platform === payload.platform
    && target.systemTemplateId === payload.systemTemplateId
    && target.systemTemplateBundleId === payload.systemTemplateBundleId
    && target.userTemplateId === payload.userTemplateId;
  if (!matches || isExpired(entry)) {
    drop(entry);
    return null;
  }
  entry.claimed = true;
  return { resources: entry.resources, revision: target.revision, screenId: entry.screenId, isRevoked: () => entry.dropped };
}

/** 확정하지 못한 편집기 effect가 정리될 때 부른다. 만료됐으면 바로 폐기하고, 아니면 남은 시간만 기다린다. */
export function releaseTemplateStartHandoff(id: string): void {
  if (current?.id !== id) return;
  current.claimed = false;
  if (isExpired(current)) drop(current);
}

/** 시작 상태를 확정했다. 같은 ID는 다시 쓸 수 없다. */
export function commitTemplateStartHandoff(id: string): void {
  const entry = current;
  if (entry?.id !== id) return;
  detach(entry);
  if (entry.resources.release) setTimeout(entry.resources.release, committedReleaseDelayMs);
}
