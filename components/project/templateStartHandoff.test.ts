import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ThemeStartPayload } from "@/lib/theme/templates";

type AuthListener = (event: string, session: { user: { id: string } } | null) => void;
const auth = vi.hoisted(() => ({ configured: false, listener: undefined as undefined | ((...args: never[]) => void), unsubscribe: vi.fn() }));
vi.mock("@/lib/supabase/config", () => ({ hasSupabaseBrowserConfig: () => auth.configured }));
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({ auth: { onAuthStateChange: (listener: (...args: never[]) => void) => { auth.listener = listener; return { data: { subscription: { unsubscribe: auth.unsubscribe } } }; } } }),
}));

import {
  claimTemplateStartHandoff, commitTemplateStartHandoff, createTemplateStartHandoff, discardPreparedTemplateStart,
  prepareTemplateStart, releaseTemplateStartHandoff, templateStartHandoffTtlMs, type TemplateStartTarget,
} from "@/components/project/templateStartHandoff";

const target: TemplateStartTarget = { mode: "user", baseTemplateId: "basic", platform: "android", preferredPlatform: "android", systemTemplateId: "v-android", systemTemplateBundleId: "bundle-1", revision: 2 };
const payload: ThemeStartPayload = { templateId: "basic", platform: "android", systemTemplateId: "v-android", systemTemplateBundleId: "bundle-1" };
const emit = (event: string, userId?: string) => (auth.listener as unknown as AuthListener)(event, userId ? { user: { id: userId } } : null);

beforeEach(() => {
  vi.useFakeTimers();
  auth.configured = false;
  auth.listener = undefined;
  auth.unsubscribe.mockReset();
});
afterEach(() => {
  // 모듈 상태를 비운다. 만료 시간이 지나면 남은 항목은 스스로 폐기된다.
  vi.advanceTimersByTime(templateStartHandoffTtlMs);
  vi.useRealTimers();
});

describe("templateStartHandoff", () => {
  it("예열과 시작이 같은 준비물을 쓰고, 더블 클릭은 같은 ID를 받는다", () => {
    const system = Promise.resolve(null);
    const load = vi.fn(() => ({ system }));
    prepareTemplateStart(target, load);
    prepareTemplateStart(target, load);
    const id = createTemplateStartHandoff(target, load, "chats");
    expect(createTemplateStartHandoff(target, load)).toBe(id);
    expect(load).toHaveBeenCalledTimes(1);
    const claimed = claimTemplateStartHandoff(id, "user", payload);
    expect(claimed).toMatchObject({ revision: 2, screenId: "chats" });
    expect(claimed?.resources.system).toBe(system);
  });

  it("확정 전에는 같은 ID로 다시 빌릴 수 있고(Strict Mode), 확정한 뒤에는 쓸 수 없다", () => {
    const id = createTemplateStartHandoff(target, () => ({ system: Promise.resolve(null) }));
    const first = claimTemplateStartHandoff(id, "user", payload);
    releaseTemplateStartHandoff(id);
    const second = claimTemplateStartHandoff(id, "user", payload);
    expect(second?.resources.system).toBe(first?.resources.system);
    commitTemplateStartHandoff(id);
    expect(claimTemplateStartHandoff(id, "user", payload)).toBeNull();
  });

  it.each([
    ["다른 variant", { ...payload, systemTemplateId: "v-ios" }, "user"],
    ["다른 플랫폼", { ...payload, platform: "ios" }, "user"],
    ["다른 내 템플릿", { ...payload, userTemplateId: "user-template:1" }, "user"],
    ["관리자 편집기", payload, "admin"],
  ] as const)("%s이면 폐기한다", (_name, other, mode) => {
    const release = vi.fn();
    const id = createTemplateStartHandoff(target, () => ({ release }));
    expect(claimTemplateStartHandoff(id, mode, other as ThemeStartPayload)).toBeNull();
    expect(release).toHaveBeenCalledOnce();
    expect(claimTemplateStartHandoff(id, "user", payload)).toBeNull();
  });

  it("30초 안에 가져가지 않으면 만료된다", () => {
    const release = vi.fn();
    const id = createTemplateStartHandoff(target, () => ({ release }));
    vi.advanceTimersByTime(templateStartHandoffTtlMs - 1);
    expect(release).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(release).toHaveBeenCalledOnce();
    expect(claimTemplateStartHandoff(id, "user", payload)).toBeNull();
  });

  it("편집기가 쓰는 중이면 느린 다운로드를 만료로 끊지 않고, 놓을 때 폐기한다", () => {
    const release = vi.fn();
    const id = createTemplateStartHandoff(target, () => ({ release }));
    const claimed = claimTemplateStartHandoff(id, "user", payload);
    vi.advanceTimersByTime(templateStartHandoffTtlMs * 2);
    expect(claimed?.isRevoked()).toBe(false);
    releaseTemplateStartHandoff(id);
    expect(claimed?.isRevoked()).toBe(true);
    expect(release).toHaveBeenCalledOnce();
  });

  it("다른 탭에서 만든 ID는 이 탭의 메모리에 없다", async () => {
    const id = createTemplateStartHandoff(target, () => ({}));
    vi.resetModules();
    const otherTab = await import("@/components/project/templateStartHandoff");
    expect(otherTab.claimTemplateStartHandoff(id, "user", payload)).toBeNull();
    expect(claimTemplateStartHandoff(id, "user", payload)).not.toBeNull();
    commitTemplateStartHandoff(id);
  });

  it("갤러리를 닫으면 예열만 버리고 시작한 요청은 남긴다", () => {
    let isWanted = () => true;
    prepareTemplateStart(target, (wanted) => { isWanted = wanted; return {}; });
    discardPreparedTemplateStart();
    expect(isWanted()).toBe(false);
    const id = createTemplateStartHandoff(target, () => ({}));
    discardPreparedTemplateStart();
    expect(claimTemplateStartHandoff(id, "user", payload)).not.toBeNull();
    commitTemplateStartHandoff(id);
  });

  it("다른 대상을 준비하면 이전 준비물을 놓는다(항상 1건)", () => {
    const release = vi.fn();
    const id = createTemplateStartHandoff(target, () => ({ release }));
    prepareTemplateStart({ ...target, systemTemplateId: "v-ios", platform: "ios" }, () => ({}));
    expect(release).toHaveBeenCalledOnce();
    expect(claimTemplateStartHandoff(id, "user", payload)).toBeNull();
  });

  it("로그아웃하거나 계정이 바뀌면 폐기하고, 같은 사용자의 토큰 갱신은 무시한다", () => {
    auth.configured = true;
    const id = createTemplateStartHandoff(target, () => ({}));
    emit("INITIAL_SESSION", "user-a");
    emit("TOKEN_REFRESHED", "user-a");
    const claimed = claimTemplateStartHandoff(id, "user", payload);
    expect(claimed?.isRevoked()).toBe(false);
    emit("SIGNED_IN", "user-b");
    expect(claimed?.isRevoked()).toBe(true);
    expect(auth.unsubscribe).toHaveBeenCalledOnce();

    const next = createTemplateStartHandoff(target, () => ({}));
    emit("SIGNED_OUT");
    expect(claimTemplateStartHandoff(next, "user", payload)).toBeNull();
  });
});
