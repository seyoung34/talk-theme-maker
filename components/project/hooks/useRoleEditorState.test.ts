// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useState } from "react";
import { createRoleDraftSignature } from "@/components/project/draftSignature";
import { useRoleEditorState, type RoleEditorSwitchGuard } from "@/components/project/hooks/useRoleEditorState";
import { useThemeDraft } from "@/components/project/hooks/useThemeDraft";
import { createInitialThemeDraft } from "@/lib/theme/project/draft";
import { createRoleDraftFromView } from "@/lib/theme/role/editorState";
import { rolesVisibleOn, roleToSlot, type CanonicalRole } from "@/lib/theme/role/registry";
import type { ThemePlatform } from "@/lib/theme/types";

vi.mock("@/lib/theme/systemTemplates", () => ({ systemTemplateRepository: { hydrateUploads: vi.fn(), prewarmUploads: vi.fn(async () => {}) } }));

const slotId = (role: CanonicalRole, platform: ThemePlatform) => roleToSlot(role, platform)!.id;
const androidOnly = [...rolesVisibleOn("android")].filter((role) => !rolesVisibleOn("ios").has(role));
const iosOnly = [...rolesVisibleOn("ios")].filter((role) => !rolesVisibleOn("android").has(role));
const manualAndroidOnlyColor = androidOnly.find((role) => roleToSlot(role, "android")!.kind === "color" && !roleToSlot(role, "android")!.autoColorRecipe)!;
const manualIosOnlyColor = iosOnly.find((role) => roleToSlot(role, "ios")!.kind === "color" && !roleToSlot(role, "ios")!.autoColorRecipe)!;
const manualCommonColor = [...rolesVisibleOn("android")].find((role) => {
  const a = roleToSlot(role, "android")!;
  const i = roleToSlot(role, "ios");
  return a.kind === "color" && i?.kind === "color" && !a.autoColorRecipe && !i.autoColorRecipe;
})!;

type Setup = {
  guard?: Partial<RoleEditorSwitchGuard>;
  enabled?: boolean;
  busy?: boolean;
  materializationPending?: boolean;
  startPlatform?: ThemePlatform;
};

/** `ProjectImporterClient`가 훅을 엮는 방식 그대로: 초안 reducer + 플랫폼 상태 + 정본 훅. */
function setupEditor(options: Setup = {}) {
  const callbacks = { onSwitchBlocked: vi.fn(), onPlatformSwitched: vi.fn() };
  const flags = { busy: options.busy ?? false, materializationPending: options.materializationPending ?? false };
  const startPlatform = options.startPlatform ?? "android";
  const guard: RoleEditorSwitchGuard = { ready: true, activeSystemTemplate: false, activeUserTemplate: false, ...options.guard };

  const view = renderHook(() => {
    const [platform, setPlatform] = useState<ThemePlatform>(startPlatform);
    const theme = useThemeDraft(createInitialThemeDraft(startPlatform, "basic"));
    const role = useRoleEditorState({
      enabled: options.enabled ?? true,
      platform,
      setPlatform,
      draft: theme.draft,
      getDraft: theme.getDraft,
      replaceDraft: theme.replaceDraft,
      guard,
      isBusy: () => flags.busy,
      isMaterializationPending: () => flags.materializationPending,
      ...callbacks,
    });
    return { platform, theme, role };
  });

  // 부트스트랩이 하는 일: 정본을 시작 뷰에서 만들어 심는다.
  act(() => view.result.current.role.seedRoleDraft(createRoleDraftFromView(createInitialThemeDraft(startPlatform, "basic"), startPlatform, "basic")));
  return { view, callbacks, flags };
}

const colorOf = (view: ReturnType<typeof setupEditor>["view"], role: CanonicalRole, platform: ThemePlatform) =>
  view.result.current.theme.draft.colors[slotId(role, platform)];

describe("useRoleEditorState", () => {
  it("편집 → 전환: 공통 role 값이 반대 플랫폼에 미리 채워지고, 반대 플랫폼 전용 role 값은 정본에 남는다", () => {
    const { view } = setupEditor();
    act(() => view.result.current.theme.setColors((colors) => ({
      ...colors,
      [slotId(manualCommonColor, "android")]: "#FF010203",
      [slotId(manualAndroidOnlyColor, "android")]: "#FF0A0B0C",
    })));
    expect(view.result.current.role.roleDraft?.colors[manualCommonColor]).toBe("#FF010203");

    let result!: ReturnType<typeof view.result.current.role.switchPlatform>;
    act(() => { result = view.result.current.role.switchPlatform("ios"); });
    expect(result).toEqual({ ok: true });
    expect(view.result.current.platform).toBe("ios");
    expect(colorOf(view, manualCommonColor, "ios")).toBe("#FF010203");
    // Android 전용 슬롯은 iOS 뷰에 없다. 그래서 내보내기 입력에도 섞이지 않는다.
    expect(Object.keys(view.result.current.theme.draft.colors).every((key) => key !== slotId(manualAndroidOnlyColor, "android"))).toBe(true);
    // 값은 정본에 남아 있다.
    expect(view.result.current.role.roleDraft?.colors[manualAndroidOnlyColor]).toBe("#FF0A0B0C");
  });

  it("전환 왕복은 불변이고, 반대 플랫폼에서 한 편집(공통·전용)은 돌아왔을 때 반영된다", () => {
    const { view } = setupEditor();
    act(() => view.result.current.theme.setColors((colors) => ({ ...colors, [slotId(manualAndroidOnlyColor, "android")]: "#FF0A0B0C" })));
    const before = view.result.current.theme.draft;

    act(() => { view.result.current.role.switchPlatform("ios"); });
    act(() => view.result.current.theme.setColors((colors) => ({
      ...colors,
      [slotId(manualIosOnlyColor, "ios")]: "#FF111111",
      [slotId(manualCommonColor, "ios")]: "#FF222222",
    })));
    act(() => { view.result.current.role.switchPlatform("android"); });

    expect(view.result.current.platform).toBe("android");
    expect(colorOf(view, manualAndroidOnlyColor, "android")).toBe("#FF0A0B0C");
    expect(colorOf(view, manualCommonColor, "android")).toBe("#FF222222");
    expect(view.result.current.role.roleDraft?.colors[manualIosOnlyColor]).toBe("#FF111111");
    // 편집하지 않은 값은 그대로다.
    expect(view.result.current.theme.draft.candidateSelections).toEqual(before.candidateSelections);

    act(() => { view.result.current.role.switchPlatform("ios"); });
    expect(colorOf(view, manualIosOnlyColor, "ios")).toBe("#FF111111");
  });

  it("전환만으로는 서명이 바뀌지 않고, 숨겨진 role 값이 바뀌면 바뀐다", () => {
    const { view } = setupEditor();
    act(() => view.result.current.theme.setColors((colors) => ({ ...colors, [slotId(manualCommonColor, "android")]: "#FF010203" })));
    const signature = () => createRoleDraftSignature(view.result.current.role.roleDraft!);
    const before = signature();
    act(() => { view.result.current.role.switchPlatform("ios"); });
    expect(signature()).toBe(before);
    act(() => { view.result.current.role.switchPlatform("android"); });
    expect(signature()).toBe(before);
    act(() => { view.result.current.role.switchPlatform("ios"); });
    act(() => view.result.current.theme.setColors((colors) => ({ ...colors, [slotId(manualIosOnlyColor, "ios")]: "#FF999999" })));
    expect(signature()).not.toBe(before);
  });

  it("전환 직전의 편집도(렌더 전이라도) 정본에 반영된다", () => {
    const { view } = setupEditor();
    act(() => {
      view.result.current.theme.setColors((colors) => ({ ...colors, [slotId(manualCommonColor, "android")]: "#FF424242" }));
      // 같은 act 안에서 렌더 없이 곧바로 전환한다.
      view.result.current.role.switchPlatform("ios");
    });
    expect(colorOf(view, manualCommonColor, "ios")).toBe("#FF424242");
  });

  it("전환 때 화면 상태 정리를 호출한다", () => {
    const { view, callbacks } = setupEditor();
    act(() => { view.result.current.role.switchPlatform("ios"); });
    expect(callbacks.onPlatformSwitched).toHaveBeenCalledWith("ios");
  });

  it("시스템 템플릿이 열려 있고 내 템플릿으로 저장되지 않았으면 거부하고 아무것도 바꾸지 않는다", () => {
    const { view, callbacks } = setupEditor({ guard: { activeSystemTemplate: true } });
    const before = view.result.current.theme.draft;
    let result!: ReturnType<typeof view.result.current.role.switchPlatform>;
    act(() => { result = view.result.current.role.switchPlatform("ios"); });
    expect(result).toEqual({ ok: false, reason: "system-template" });
    expect(view.result.current.platform).toBe("android");
    expect(view.result.current.theme.draft).toBe(before);
    expect(callbacks.onSwitchBlocked).toHaveBeenCalledWith("system-template");
    expect(callbacks.onPlatformSwitched).not.toHaveBeenCalled();
    expect(view.result.current.role.getSwitchBlock("ios")).toBe("system-template");
  });

  it("양쪽 variant를 합쳐 연 시스템 템플릿은 저장 없이 전환하고, 합치지 않았으면 여전히 거부한다", () => {
    const merged = setupEditor({ guard: { activeSystemTemplate: true, roleMerged: true } });
    act(() => { merged.view.result.current.role.switchPlatform("ios"); });
    expect(merged.view.result.current.platform).toBe("ios");
    const notMerged = setupEditor({ guard: { activeSystemTemplate: true, roleMerged: false } });
    act(() => { notMerged.view.result.current.role.switchPlatform("ios"); });
    expect(notMerged.view.result.current.platform).toBe("android");
  });

  it("내 템플릿으로 저장된 시스템 템플릿 작업은 전환할 수 있다", () => {
    const { view } = setupEditor({ guard: { activeSystemTemplate: true, activeUserTemplate: true } });
    act(() => { view.result.current.role.switchPlatform("ios"); });
    expect(view.result.current.platform).toBe("ios");
  });

  // @good-test 2026-11-29 로컬: components/project/hooks/useRoleEditorState.ts의 실수를 잡아냈다.
  it("저장·내보내기 중이거나 이미지 준비 중이면 거부한다", () => {
    const { view, flags, callbacks } = setupEditor();
    flags.busy = true;
    let result!: ReturnType<typeof view.result.current.role.switchPlatform>;
    act(() => { result = view.result.current.role.switchPlatform("ios"); });
    expect(result).toEqual({ ok: false, reason: "busy" });
    flags.busy = false;
    flags.materializationPending = true;
    act(() => { result = view.result.current.role.switchPlatform("ios"); });
    expect(result).toEqual({ ok: false, reason: "materialization-pending" });
    expect(callbacks.onSwitchBlocked).toHaveBeenCalledWith("materialization-pending");
    expect(view.result.current.platform).toBe("android");
  });

  it("불러오는 중에는 거부하고, 같은 플랫폼 선택은 안내 없이 거부한다", () => {
    const loading = setupEditor({ guard: { ready: false } });
    let result!: ReturnType<typeof loading.view.result.current.role.switchPlatform>;
    act(() => { result = loading.view.result.current.role.switchPlatform("ios"); });
    expect(result).toEqual({ ok: false, reason: "not-ready" });

    const { view, callbacks } = setupEditor();
    act(() => { result = view.result.current.role.switchPlatform("android"); });
    expect(result).toEqual({ ok: false, reason: "same-platform" });
    expect(callbacks.onSwitchBlocked).not.toHaveBeenCalled();
  });

  it("기능 플래그가 꺼져 있으면 정본을 만들지 않고 전환은 항상 거부한다", () => {
    const { view } = setupEditor({ enabled: false });
    expect(view.result.current.role.roleDraft).toBeUndefined();
    expect(view.result.current.role.getRoleDraft()).toBeUndefined();
    let result!: ReturnType<typeof view.result.current.role.switchPlatform>;
    act(() => { result = view.result.current.role.switchPlatform("ios"); });
    expect(result).toEqual({ ok: false, reason: "disabled" });
    expect(view.result.current.platform).toBe("android");
  });

  it("초기화(새 정본을 심는 것)는 숨겨진 role 값까지 지운다", () => {
    const { view } = setupEditor();
    act(() => view.result.current.theme.setColors((colors) => ({ ...colors, [slotId(manualAndroidOnlyColor, "android")]: "#FF0A0B0C" })));
    act(() => { view.result.current.role.switchPlatform("ios"); });
    expect(view.result.current.role.roleDraft?.colors[manualAndroidOnlyColor]).toBe("#FF0A0B0C");

    // startDefaultTemplate와 같은 순서: 뷰와 정본을 함께 새로 만든다.
    const fresh = createInitialThemeDraft("android", "basic");
    act(() => {
      view.result.current.theme.replaceDraft(fresh);
      view.result.current.role.seedRoleDraft(createRoleDraftFromView(fresh, "android", "basic"));
    });
    expect(view.result.current.role.roleDraft?.colors[manualAndroidOnlyColor]).toBeUndefined();
    expect(Object.keys(view.result.current.role.roleDraft!.colors)).toEqual([]);
  });

  it("getRoleDraft는 저장 직전에 수화한 업로드를 반영한다", () => {
    const { view } = setupEditor();
    const bg = slotId("chat_background", "android");
    const upload = { id: `${bg}:upload:1`, file: new File([new Uint8Array(2)], "bg.png"), source: "user" as const };
    const roleDraft = view.result.current.role.getRoleDraft({ uploads: { [bg]: [upload] } });
    expect(roleDraft?.uploads.chat_background?.[0]?.id).toBe("chat_background:upload:1");
  });

  it("색상 편집은 바뀐 bucket만 다시 만들고 정본은 전체 lift와 같다", () => {
    const { view } = setupEditor();
    const before = view.result.current.role.roleDraft!;
    act(() => view.result.current.theme.setColors((colors) => ({ ...colors, [slotId(manualCommonColor, "android")]: "#FF010203" })));
    const after = view.result.current.role.roleDraft!;
    expect(after.colors[manualCommonColor]).toBe("#FF010203");
    expect(after).not.toBe(before);
    expect(after.uploads).toBe(before.uploads);
    expect(after.bubble.geometry).toBe(before.bubble.geometry);
    // 증분 결과는 `getRoleDraft`(전체 lift)와 같아야 한다.
    expect(after).toEqual(view.result.current.role.getRoleDraft());
  });
});
