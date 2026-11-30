import { act, renderHook, waitFor } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const takeTemplateStartPayload = vi.fn();

vi.mock("@/components/project/editorSession", () => ({
  persistEditorSession: vi.fn(),
  takeTemplateStartPayload: (...args: unknown[]) => takeTemplateStartPayload(...args),
}));
vi.mock("@/lib/theme/project/catalogPreviewHydration", () => ({ hydrateCatalogPreviewUrls: vi.fn(async (uploads: unknown) => uploads) }));
vi.mock("@/lib/theme/systemTemplates", () => ({ systemTemplateRepository: { getMetadata: vi.fn(), get: vi.fn(), hydrateUploads: vi.fn(), prewarmUploads: vi.fn(async () => {}) } }));

import { useEditorBootstrap } from "@/components/project/hooks/useEditorBootstrap";
import { useRoleEditorState } from "@/components/project/hooks/useRoleEditorState";
import { useThemeDraft } from "@/components/project/hooks/useThemeDraft";
import { clearAutosaveDraft, readAutosaveDraft, writeAutosaveDraft } from "@/lib/theme/project/autosaveDraft";
import { createRoleDraftFromView } from "@/lib/theme/role/editorState";
import { createInitialThemeDraft } from "@/lib/theme/project/draft";
import { resolveRecordDraft, userTemplateRecordToThemeDraft } from "@/lib/theme/role/persistence";
import { roleToSlot, rolesVisibleOn, type CanonicalRole } from "@/lib/theme/role/registry";
import { getThemeSlots } from "@/lib/theme/templates";
import type { ThemePlatform } from "@/lib/theme/types";
import { getUserTemplate, saveUserTemplate } from "@/lib/theme/userTemplates";

/**
 * iOS로 새 프로젝트를 시작하는 경우(`payload.platform === "ios"`). 부트스트랩이 정본(seed)을 만들 때 쓰는 플랫폼이
 * 초기 draft(iOS 슬롯 키)와 같아야 한다 — 다르면 시작 선택이 다른 플랫폼의 기본값으로 채워진다.
 */

const slotId = (role: CanonicalRole, platform: ThemePlatform) => roleToSlot(role, platform)!.id;
const iosOnlyManualColor = [...rolesVisibleOn("ios")].find((role) => !rolesVisibleOn("android").has(role) && roleToSlot(role, "ios")!.kind === "color" && !roleToSlot(role, "ios")!.autoColorRecipe) as CanonicalRole;
const commonManualColor = [...rolesVisibleOn("ios")].find((role) => {
  const ios = roleToSlot(role, "ios")!;
  const android = roleToSlot(role, "android");
  return ios.kind === "color" && android?.kind === "color" && !ios.autoColorRecipe && !android.autoColorRecipe;
}) as CanonicalRole;
/** 기본 선택이 플랫폼마다 다른 role(iOS는 `:base`, Android는 자동 팔레트). seed 플랫폼을 가르는 표지다. */
const platformDependentDefaultRole = "notification_background_color" as CanonicalRole;

function setupEditor() {
  const spies = {
    hydratePreviewUploads: vi.fn(async () => ({})),
    onRecoveryRestored: vi.fn(),
    requestAutosaveDecision: vi.fn(async () => "discard" as const),
    onAutosaveArmed: vi.fn(),
    onAutosaveRestored: vi.fn(),
  };
  const noop = () => undefined;
  const view = renderHook(() => {
    const [platform, setPlatform] = useState<ThemePlatform>("android");
    const [templateId, setTemplateId] = useState<"basic">("basic");
    const theme = useThemeDraft();
    const role = useRoleEditorState({
      enabled: true,
      platform,
      setPlatform,
      draft: theme.draft,
      getDraft: theme.getDraft,
      replaceDraft: theme.replaceDraft,
      guard: { ready: true, activeSystemTemplate: false, activeUserTemplate: false },
    });
    useEditorBootstrap({
      ...spies,
      mode: "user",
      resumeToken: null,
      setActiveGroup: noop, setActiveSection: noop, setActiveSystemTemplate: noop, setActiveUserTemplate: noop,
      setInitialLoadState: noop, setNotice: noop, setPlatform: setPlatform as never, setSelectedSlotId: noop,
      setSystemCreditCost: noop, setSystemDescription: noop, setSystemPriceAmount: noop, setSystemPricingType: noop,
      setSystemStatus: noop, setSystemTags: noop, setSystemTemplateBundleId: noop, setSourceSystemTemplateBundleId: noop,
      setSystemTitle: noop, setSystemVisibility: noop, setTemplateId: setTemplateId as never,
      replaceDraft: theme.replaceDraft,
      seedRoleDraft: role.seedRoleDraft,
      skipDefaultSelectionReset: noop,
    });
    return { platform, templateId, theme, role };
  });
  return { view, spies };
}

beforeEach(async () => {
  vi.stubEnv("NEXT_PUBLIC_ROLE_DRAFT_READ_ENABLED", "1");
  takeTemplateStartPayload.mockReset();
  await clearAutosaveDraft("user");
});
afterEach(() => vi.unstubAllEnvs());

describe("iOS로 새 프로젝트 시작 (payload.platform = ios)", () => {
  async function startOnIos() {
    takeTemplateStartPayload.mockReturnValue({ templateId: "basic", platform: "ios", editMode: "user" });
    const editor = setupEditor();
    await waitFor(() => expect(editor.spies.onAutosaveArmed).toHaveBeenCalled());
    return editor;
  }

  it("뷰는 iOS 슬롯 키이고 정본(seed)도 iOS 기준 시작 선택으로 만들어진다", async () => {
    const { view } = await startOnIos();
    expect(view.result.current.platform).toBe("ios");

    const iosSlotIds = new Set(getThemeSlots("ios").map((slot) => slot.id));
    const draft = view.result.current.theme.draft;
    expect(Object.keys(draft.candidateSelections).length).toBeGreaterThan(0);
    expect(Object.keys(draft.candidateSelections).every((id) => iosSlotIds.has(id))).toBe(true);

    // seed가 다른 플랫폼(android)으로 만들어졌다면 이 role의 기본 선택이 Android 기본(자동 팔레트)이 된다.
    const expected = createRoleDraftFromView(createInitialThemeDraft("ios", "basic"), "ios", "basic");
    expect(expected.selections[platformDependentDefaultRole]).toBe(`${platformDependentDefaultRole}:base`);
    // 편집기가 들고 있는 정본의 선택은 모두 iOS 기준 값과 같다. (활성 플랫폼에서 보이는 role은 뷰에서 오므로, 기본 후보가 없는 role은 빠져 있을 수 있다.)
    const held = view.result.current.role.roleDraft!.selections as Record<string, string | undefined>;
    expect(Object.keys(held).length).toBeGreaterThan(0);
    for (const [role, value] of Object.entries(held)) expect(value, role).toBe((expected.selections as Record<string, string | undefined>)[role]);
    expect(held[platformDependentDefaultRole]).toBe(`${platformDependentDefaultRole}:base`);
    // 반대 플랫폼(Android) 전용 role의 시작 선택도 정본에 채워져 있다(전환해도 값이 생기지 않게).
    expect(held.main_header_color).toBe(expected.selections.main_header_color);
    expect(view.result.current.role.getRoleDraft()?.selections[platformDependentDefaultRole]).toBe(`${platformDependentDefaultRole}:base`);
  });

  it("편집 → Android 전환 → iOS 복귀에서 값이 보존된다", async () => {
    const { view } = await startOnIos();
    act(() => view.result.current.theme.setColors((colors) => ({
      ...colors,
      [slotId(iosOnlyManualColor, "ios")]: "#FF0A0B0C",
      [slotId(commonManualColor, "ios")]: "#FF010203",
    })));

    act(() => { expect(view.result.current.role.switchPlatform("android")).toEqual({ ok: true }); });
    expect(view.result.current.platform).toBe("android");
    const android = view.result.current.theme.draft;
    expect(android.colors[slotId(commonManualColor, "android")]).toBe("#FF010203"); // 공통 role은 미리 채워진다
    expect(Object.keys(android.colors)).not.toContain(slotId(iosOnlyManualColor, "ios")); // iOS 전용 값은 숨겨진다
    expect(view.result.current.role.roleDraft?.colors[iosOnlyManualColor]).toBe("#FF0A0B0C"); // 정본에는 남는다

    act(() => { expect(view.result.current.role.switchPlatform("ios")).toEqual({ ok: true }); });
    expect(view.result.current.platform).toBe("ios");
    expect(view.result.current.theme.draft.colors[slotId(iosOnlyManualColor, "ios")]).toBe("#FF0A0B0C");
    expect(view.result.current.theme.draft.colors[slotId(commonManualColor, "ios")]).toBe("#FF010203");
  });

  it("내 템플릿·자동 저장에 platform이 ios로 기록되고, 정본의 편집 값이 함께 저장된다", async () => {
    const { view } = await startOnIos();
    act(() => view.result.current.theme.setColors((colors) => ({ ...colors, [slotId(iosOnlyManualColor, "ios")]: "#FF0A0B0C" })));
    // 전환 왕복 뒤에도 같다.
    act(() => { view.result.current.role.switchPlatform("android"); });
    act(() => { view.result.current.role.switchPlatform("ios"); });

    const { theme, role, platform } = view.result.current;
    const draft = theme.draft;
    const saved = await saveUserTemplate({
      name: "iOS 새 프로젝트",
      templateId: "basic",
      platform,
      uploads: draft.uploads,
      colors: draft.colors,
      candidateSelections: draft.candidateSelections,
      bubbleEdits: { geometry: draft.bubbleGeometry, markers: draft.bubbleMarkers, insets: draft.bubbleInsets, stretch: draft.bubbleStretch, flipX: draft.bubbleFlipX },
      roleDraft: role.getRoleDraft(),
      sourceSystemTemplateBundleId: null,
    });
    expect(saved.platform).toBe("ios");
    const read = (await getUserTemplate(saved.id))!;
    expect(read.platform).toBe("ios");
    expect(Object.keys(read.colors)).toContain(slotId(iosOnlyManualColor, "ios"));
    const resolved = resolveRecordDraft({ platform: read.platform, templateId: read.templateId, draft: userTemplateRecordToThemeDraft(read), schema: read.schema, roleDraft: read.roleDraft, mirrorSig: read.mirrorSig }, { enabled: true });
    expect(resolved).toMatchObject({ ok: true, via: "roleDraft" });
    if (resolved.ok) {
      expect(resolved.roleDraft?.colors[iosOnlyManualColor]).toBe("#FF0A0B0C");
      expect(resolved.roleDraft?.selections[platformDependentDefaultRole]).toBe(`${platformDependentDefaultRole}:base`);
    }

    const written = await writeAutosaveDraft({
      mode: "user",
      source: { templateId: "basic", platform, templateName: "iOS 새 프로젝트" },
      editor: { activeSection: "main", activeGroup: "background" },
      draft,
      roleDraft: role.getRoleDraft(),
    }, null);
    expect(written.status).toBe("saved");
    const autosave = (await readAutosaveDraft("user"))!;
    expect(autosave.source.platform).toBe("ios");
    expect(autosave.roleDraft?.colors[iosOnlyManualColor]).toBe("#FF0A0B0C");
  });
});
