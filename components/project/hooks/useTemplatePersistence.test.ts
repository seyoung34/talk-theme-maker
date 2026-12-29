// @vitest-environment happy-dom
import { useState } from "react";
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const saveUserTemplate = vi.fn();
vi.mock("@/lib/theme/userTemplates", () => ({ saveUserTemplate: (...args: unknown[]) => saveUserTemplate(...args) }));
vi.mock("@/components/project/editorSession", () => ({ persistEditorSession: vi.fn() }));
vi.mock("@/lib/analytics/ga4", () => ({ trackAnalyticsEvent: vi.fn() }));
vi.mock("@/lib/theme/systemTemplates", () => ({ systemTemplateRepository: { save: vi.fn() } }));

import { useTemplatePersistence } from "@/components/project/hooks/useTemplatePersistence";
import { systemTemplateRepository } from "@/lib/theme/systemTemplates";
import { createEmptyThemeDraft } from "@/lib/theme/project/draft";
import { createEmptyRoleDraft } from "@/lib/theme/role/projection";
import { RoleAuthorityCancelledError, RoleAuthorityConflictError, RoleAuthorityUnsupportedEditError } from "@/lib/theme/systemTemplates/saveRoleAuthorityErrors";

const bundleA = "abcdef01-2345-6789-abcd-ef0123456789";
const bundleB = "abcdef02-2345-6789-abcd-ef0123456789";

function createOptions(overrides: Record<string, unknown> = {}) {
  return {
    activeSystemTemplate: null,
    activeUserTemplate: null,
    getDraft: () => createEmptyThemeDraft(),
    ensureSystemTemplateUploadsHydrated: vi.fn(async () => ({})),
    isAdminMode: false,
    mode: "user" as const,
    platform: "android" as const,
    saveMode: "saveAs" as const,
    saveName: "내 템플릿",
    setActiveSystemTemplate: vi.fn(),
    setActiveUserTemplate: vi.fn(),
    setNotice: vi.fn(),
    setSaveDialogOpen: vi.fn(),
    setSystemSaveDialogOpen: vi.fn(),
    setSystemTemplateBundleId: vi.fn(),
    setSourceSystemTemplateBundleId: vi.fn(),
    sourceSystemTemplateBundleId: null,
    systemCreditCost: "", systemDescription: "", systemPriceAmount: "", systemPricingType: "free" as const,
    systemStatus: "draft" as const, systemTags: "", systemTemplateBundleId: null, systemTitle: "", systemVisibility: "private" as const,
    templateId: "basic" as const,
    ...overrides,
  };
}

function systemTemplate(bundleId: string) {
  return { id: "variant-id", bundleId, title: "원본", tags: [], status: "published", visibility: "public", pricingType: "free", createdAt: 1 };
}

async function save(options: ReturnType<typeof createOptions>) {
  const { result } = renderHook(() => useTemplatePersistence(options as never));
  await act(async () => { await result.current.saveCurrentTemplate(); });
}

function lastSavedOrigin() {
  return saveUserTemplate.mock.calls.at(-1)?.[0].sourceSystemTemplateBundleId;
}

beforeEach(() => {
  saveUserTemplate.mockReset();
  saveUserTemplate.mockImplementation(async (record: Record<string, unknown>) => ({
    ...record, id: (record.id as string | undefined) ?? "user-template:1", name: "내 템플릿", createdAt: 1, updatedAt: 2, templateId: "basic", platform: "android",
    sourceSystemTemplateBundleId: record.sourceSystemTemplateBundleId ?? null,
  }));
});

describe("내 템플릿 저장은 getDraft의 최신 초안을 싣는다", () => {
  it("saves the applied AI baseline rather than the edited draft", async () => {
    const project = { schema: 1, jobId: "engine", appliedRevision: 3, appliedAt: "2026-01-01T00:00:00Z", baseline: { main_background: "original" }, applied: { background: "bg" } };
    await save(createOptions({ getAiJobId: () => "engine", getAiProject: () => project }));
    expect(saveUserTemplate).toHaveBeenCalledWith(expect.objectContaining({ aiOrigin: { jobId: "engine", appliedManifestRevision: 3, baselineVersion: 1, baseline: { main_background: "original" }, acceptedBackgroundId: "bg" } }));
  });
  it("keeps the saved origin when restoring is pending and never promotes an unverified legacy baseline", async () => {
    const aiOrigin = { jobId: "engine", appliedManifestRevision: 2, baselineVersion: 1, baseline: { main_background: "original" } };
    await save(createOptions({ getAiJobId: () => "engine", activeUserTemplate: { id: "one", name: "내 템플릿", createdAt: 1, aiOrigin } }));
    expect(saveUserTemplate.mock.calls.at(-1)?.[0].aiOrigin).toEqual(aiOrigin);
    await save(createOptions({ getAiJobId: () => "engine", getAiProject: () => ({ jobId: "engine", revisionDisabled: true, baseline: {} }) }));
    expect(saveUserTemplate.mock.calls.at(-1)?.[0].aiOrigin).toBeUndefined();
  });
  it("색·선택·말풍선·장식·디자인을 모두 getDraft에서 읽는다", async () => {
    const geometry = { stretch: { x: 1, y: 2 }, contentInsets: { top: 1, right: 2, bottom: 3, left: 4 } };
    const draft = {
      ...createEmptyThemeDraft(),
      colors: { main_title_color: "#111111" },
      candidateSelections: { main_title_color: "main_title_color:base" },
      bubbleGeometry: { bubble_me_1: geometry },
      bubbleMarkers: { bubble_me_1: { left: 1 } },
      bubbleInsets: { bubble_me_1: { top: 1 } },
      bubbleStretch: { bubble_me_1: { x: 1 } },
      bubbleFlipX: { bubble_me_1: true },
      bubbleDesigns: { bubble_me_1: { id: "d" } },
      bubbleDecorationSources: { deco: new File(["x"], "deco.png") },
    };
    const getDraft = vi.fn(() => draft);
    await save(createOptions({ getDraft }) as never);
    expect(getDraft).toHaveBeenCalled();
    expect(saveUserTemplate).toHaveBeenCalledWith(expect.objectContaining({
      colors: draft.colors,
      candidateSelections: draft.candidateSelections,
      bubbleEdits: { geometry: draft.bubbleGeometry, markers: draft.bubbleMarkers, insets: draft.bubbleInsets, stretch: draft.bubbleStretch, flipX: draft.bubbleFlipX },
      bubbleDesigns: draft.bubbleDesigns,
      bubbleDecorationSources: draft.bubbleDecorationSources,
    }));
  });
});

describe("시스템 role 저장 연결", () => {
  it("확인 취소 시 오류 알림 없이 저장 대화상자를 유지한다", async () => {
    vi.stubEnv("NEXT_PUBLIC_SYSTEM_ROLE_AUTHORITY_WRITE_ENABLED", "1");
    vi.stubEnv("NEXT_PUBLIC_ROLE_DRAFT_READ_ENABLED", "1");
    vi.stubEnv("NEXT_PUBLIC_SYSTEM_TEMPLATE_SWITCH_ENABLED", "1");
    const write = vi.fn();
    const upload = vi.fn();
    vi.mocked(systemTemplateRepository.save).mockImplementationOnce(async input => {
      const confirmed = await input.confirmRoleChanges!([{ platform: "ios", role: "main_title_color" }]);
      if (!confirmed) throw new RoleAuthorityCancelledError();
      upload(); write();
      throw new Error("unexpected write");
    });
    const options = createOptions({ isAdminMode: true, systemTitle: "원본", activeSystemTemplate: { ...systemTemplate(bundleA), roleMerge: { variantIds: {}, editorBaseline: createEmptyRoleDraft() } }, getRoleDraft: createEmptyRoleDraft });
    const hook = renderHook(() => useTemplatePersistence(options as never));
    let saving!: Promise<void>;
    await act(async () => { saving = hook.result.current.saveSystemTemplate(); });
    expect(hook.result.current.roleChanges).toEqual([{ platform: "ios", role: "main_title_color" }]);
    await act(async () => { hook.result.current.resolveRoleChanges(false); await saving; });
    expect(options.setNotice).toHaveBeenLastCalledWith(null);
    expect(options.setNotice.mock.calls.some(([notice]) => notice?.tone === "error")).toBe(false);
    expect(options.setSystemSaveDialogOpen).not.toHaveBeenCalled();
    expect(upload).not.toHaveBeenCalled();
    expect(write).not.toHaveBeenCalled();
    vi.unstubAllEnvs();
  });
  it.each([
    [new RoleAuthorityConflictError(), "다른 곳에서 바뀌었습니다"],
    [new RoleAuthorityUnsupportedEditError([{ platform: "ios", key: "bubble.decorationSources", reason: "unsupported-decoration-sources" }]), "말풍선 장식은 저장할 수 없습니다"],
  ])("저장 오류를 관리자에게 알린다", async (error, message) => {
    vi.mocked(systemTemplateRepository.save).mockRejectedValueOnce(error);
    const options = createOptions({ isAdminMode: true, systemTitle: "원본", activeSystemTemplate: systemTemplate(bundleA) });
    const hook = renderHook(() => useTemplatePersistence(options as never));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    await act(async () => { await hook.result.current.saveSystemTemplate(); });
    expect(options.setNotice).toHaveBeenLastCalledWith(expect.objectContaining({ tone: "error", message: expect.stringContaining(message) }));
    log.mockRestore();
  });

  it("부분 실패와 낡은 정본·미리보기 및 건너뛴 변경을 함께 안내한다", async () => {
    const data = { ok: false, appliedRoles: [], partial: { ok: ["android"], failed: [{ platform: "ios", reason: "error", roles: ["main_title_color"] }] }, roleDraftStale: true, previewStale: ["ios"], skipped: [{ platform: "ios", key: "bubble.legacy", reason: "unsupported-legacy-edit" }], newUpdatedAt: {} };
    vi.mocked(systemTemplateRepository.save).mockImplementationOnce(async input => { input.onSaveResult?.(data as never); return { ...systemTemplate(bundleA), baseTemplateId: "basic", platform: "android" } as never; });
    vi.stubEnv("NEXT_PUBLIC_SYSTEM_ROLE_AUTHORITY_WRITE_ENABLED", "1");
    vi.stubEnv("NEXT_PUBLIC_ROLE_DRAFT_READ_ENABLED", "1");
    vi.stubEnv("NEXT_PUBLIC_SYSTEM_TEMPLATE_SWITCH_ENABLED", "1");
    const options = createOptions({ isAdminMode: true, systemTitle: "원본", activeSystemTemplate: { ...systemTemplate(bundleA), roleMerge: { variantIds: {}, editorBaseline: createEmptyRoleDraft() } }, getRoleDraft: createEmptyRoleDraft });
    const hook = renderHook(() => useTemplatePersistence(options as never));
    await act(async () => { await hook.result.current.saveSystemTemplate(); });
    const notice = options.setNotice.mock.lastCall?.[0];
    expect(notice.message).toContain("ios: main_title_color");
    expect(notice.message).toContain("정본 갱신에 실패");
    expect(notice.message).toContain("미리보기 갱신 실패");
    expect(notice.message).toContain("이전 형식 편집은 저장할 수 없습니다");
    vi.unstubAllEnvs();
  });
  it.each([["0", "1"], ["1", "0"]])("관리자 모드에서는 일반 사용자 플래그(읽기=%s 전환=%s)와 무관하게 기준선이 있으면 role 필드를 전달한다", async (read, toggle) => {
    vi.stubEnv("NEXT_PUBLIC_ROLE_DRAFT_READ_ENABLED", read);
    vi.stubEnv("NEXT_PUBLIC_SYSTEM_TEMPLATE_SWITCH_ENABLED", toggle);
    const saveSystem = vi.mocked(systemTemplateRepository.save);
    saveSystem.mockReset().mockResolvedValue({ ...systemTemplate(bundleA), baseTemplateId: "basic", platform: "android" } as never);
    const options = createOptions({ isAdminMode: true, systemTitle: "원본", activeSystemTemplate: { ...systemTemplate(bundleA), roleMerge: { variantIds: {}, editorBaseline: createEmptyRoleDraft() } }, getRoleDraft: createEmptyRoleDraft });
    const hook = renderHook(() => useTemplatePersistence(options as never));
    await act(async () => { await hook.result.current.saveSystemTemplate(); });
    expect(saveSystem).toHaveBeenCalledOnce();
    expect(saveSystem.mock.lastCall?.[0]).toHaveProperty("editorRoleDraft");
    expect(saveSystem.mock.lastCall?.[0]).toHaveProperty("editorBaseline");
    expect(saveSystem.mock.lastCall?.[0]).toHaveProperty("onSaveResult");
    vi.unstubAllEnvs();
  });

  it.each([
    ["부분 실패", false, [{ platform: "ios", reason: "error", roles: ["main_title_color"] }], [], false],
    ["건너뜀", true, [], [{ platform: "ios", key: "main_title_color", reason: "missing-variant" }], false],
    ["전체 성공", true, [], [], true],
  ])("%s 결과의 저장 완료 알림", async (_name, ok, failed, skipped, shouldNotify) => {
    vi.stubEnv("NEXT_PUBLIC_SYSTEM_ROLE_AUTHORITY_WRITE_ENABLED", "1");
    vi.stubEnv("NEXT_PUBLIC_ROLE_DRAFT_READ_ENABLED", "1");
    vi.stubEnv("NEXT_PUBLIC_SYSTEM_TEMPLATE_SWITCH_ENABLED", "1");
    const saveSystem = vi.mocked(systemTemplateRepository.save);
    saveSystem.mockReset().mockImplementation(async (input) => {
      input.onSaveResult?.({ ok, appliedRoles: [], partial: { ok: ["android"], failed }, roleDraftStale: false, skipped, newUpdatedAt: {} } as never);
      return { ...systemTemplate(bundleA), baseTemplateId: "basic", platform: "android" } as never;
    });
    const onTemplateSaved = vi.fn();
    const options = createOptions({ isAdminMode: true, systemTitle: "원본", activeSystemTemplate: { ...systemTemplate(bundleA), roleMerge: { variantIds: {}, editorBaseline: createEmptyRoleDraft() } }, getRoleDraft: createEmptyRoleDraft, onTemplateSaved });
    const hook = renderHook(() => useTemplatePersistence(options as never));
    await act(async () => { await hook.result.current.saveSystemTemplate(); });
    expect(saveSystem).toHaveBeenCalledOnce();
    expect(onTemplateSaved).toHaveBeenCalledTimes(shouldNotify ? 1 : 0);
    vi.unstubAllEnvs();
  });
  it("기준선을 전달하고 부분 실패 role을 재시도하며 저장된 role만 기준선을 갱신한다", async () => {
    vi.stubEnv("NEXT_PUBLIC_SYSTEM_ROLE_AUTHORITY_WRITE_ENABLED", "1");
    vi.stubEnv("NEXT_PUBLIC_ROLE_DRAFT_READ_ENABLED", "1");
    vi.stubEnv("NEXT_PUBLIC_SYSTEM_TEMPLATE_SWITCH_ENABLED", "1");
    const baseline = createEmptyRoleDraft();
    const edited = createEmptyRoleDraft();
    edited.colors.main_title_color = "#123456";
    edited.colors.chat_background_color = "#abcdef";
    const resultData = { ok: false, appliedRoles: ["main_title_color"], partial: { ok: ["android"], failed: [{ platform: "ios", reason: "error", roles: ["chat_background_color"] }] }, roleDraftStale: true, skipped: [], newUpdatedAt: {} };
    const saveSystem = vi.mocked(systemTemplateRepository.save);
    saveSystem.mockImplementation(async (input) => { input.onSaveResult?.(resultData as never); return { ...systemTemplate(bundleA), baseTemplateId: "basic", platform: "android" } as never; });
    const options = createOptions({ isAdminMode: true, systemTitle: "원본", activeSystemTemplate: { ...systemTemplate(bundleA), roleMerge: { variantIds: {}, editorBaseline: baseline } }, getRoleDraft: () => edited });
    const hook = renderHook(({ value }) => useTemplatePersistence(value as never), { initialProps: { value: options } });
    await act(async () => { await hook.result.current.saveSystemTemplate(); });
    expect(saveSystem.mock.lastCall?.[0]).toMatchObject({ editorBaseline: baseline, editorRoleDraft: edited });
    expect(baseline.colors).toEqual({});
    expect(hook.result.current.systemRoleSaveResult).toEqual(resultData);
    const saved = options.setActiveSystemTemplate.mock.lastCall?.[0];
    expect(saved.roleMerge.editorBaseline.colors).toEqual({ main_title_color: "#123456" });
    hook.rerender({ value: { ...options, activeSystemTemplate: saved } });
    await act(async () => { await hook.result.current.saveSystemTemplate(); });
    expect(saveSystem.mock.lastCall?.[0].propagateRoles).toEqual(["chat_background_color"]);
    vi.unstubAllEnvs();
  });

  it("복구 초안처럼 기준선이 없거나 쓰기 플래그가 꺼지면 새 필드를 전달하지 않는다", async () => {
    vi.stubEnv("NEXT_PUBLIC_ROLE_DRAFT_READ_ENABLED", "1");
    vi.stubEnv("NEXT_PUBLIC_SYSTEM_TEMPLATE_SWITCH_ENABLED", "1");
    const saveSystem = vi.mocked(systemTemplateRepository.save);
    saveSystem.mockResolvedValue({ ...systemTemplate(bundleA), baseTemplateId: "basic", platform: "android" } as never);
    for (const disabled of ["1", "0"]) {
      vi.stubEnv("NEXT_PUBLIC_ADMIN_ROLE_EDITOR_DISABLED", disabled);
      const options = createOptions({ isAdminMode: true, systemTitle: "원본", activeSystemTemplate: { ...systemTemplate(bundleA), roleMerge: { variantIds: {}, ...(disabled === "1" ? { editorBaseline: createEmptyRoleDraft() } : {}) } }, getRoleDraft: createEmptyRoleDraft });
      const hook = renderHook(() => useTemplatePersistence(options as never));
      await act(async () => { await hook.result.current.saveSystemTemplate(); });
      expect(saveSystem.mock.lastCall?.[0]).not.toHaveProperty("editorRoleDraft");
      expect(saveSystem.mock.lastCall?.[0]).not.toHaveProperty("editorBaseline");
      expect(saveSystem.mock.lastCall?.[0]).not.toHaveProperty("onSaveResult");
      hook.unmount();
    }
    vi.unstubAllEnvs();
  });

  it.each(["role-authority-conflict", "role-authority-unsupported-edit"])("%s 오류를 훅에서 노출한다", async code => {
    const error = Object.assign(new Error(code), { code });
    vi.mocked(systemTemplateRepository.save).mockRejectedValueOnce(error);
    const options = createOptions({ isAdminMode: true, systemTitle: "원본", activeSystemTemplate: systemTemplate(bundleA) });
    const hook = renderHook(() => useTemplatePersistence(options as never));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    await act(async () => { await hook.result.current.saveSystemTemplate(); });
    expect(hook.result.current.systemRoleSaveError).toBe(error);
    log.mockRestore();
  });
});

describe("useTemplatePersistence 시스템 템플릿 출처", () => {
  it("시스템 템플릿에서 시작해 처음 저장하면 그 bundle을 기록하고 별도 상태에 반영한다", async () => {
    const options = createOptions({ activeSystemTemplate: systemTemplate(bundleA), systemTemplateBundleId: bundleA });
    await save(options);

    expect(lastSavedOrigin()).toBe(bundleA);
    expect(options.setSourceSystemTemplateBundleId).toHaveBeenCalledWith(bundleA);
  });

  it("내 템플릿이 열려 있으면 남아 있는 시스템 템플릿 상태가 아니라 별도 출처 상태를 기록한다", async () => {
    // 저장 직후에도 activeSystemTemplate/systemTemplateBundleId는 남는다. 다른 bundle이어도 따라가지 않는다.
    const options = createOptions({
      activeSystemTemplate: systemTemplate(bundleB),
      systemTemplateBundleId: bundleB,
      activeUserTemplate: { id: "user-template:1", name: "내 템플릿", createdAt: 1 },
      sourceSystemTemplateBundleId: bundleA,
      saveMode: "overwrite" as const,
    });
    await save(options);

    expect(lastSavedOrigin()).toBe(bundleA);
  });

  it("출처가 기록되지 않은 내 템플릿을 덮어써도 남아 있는 시스템 상태에서 추정하지 않는다", async () => {
    const options = createOptions({
      activeSystemTemplate: systemTemplate(bundleB),
      systemTemplateBundleId: bundleB,
      activeUserTemplate: { id: "user-template:1", name: "내 템플릿", createdAt: 1 },
      sourceSystemTemplateBundleId: null,
      saveMode: "overwrite" as const,
    });
    await save(options);

    expect(lastSavedOrigin()).toBeNull();
  });

  it("기본 템플릿에서 시작한 작업은 null을 명시적으로 기록한다", async () => {
    await save(createOptions());

    expect(saveUserTemplate.mock.calls[0][0]).toHaveProperty("sourceSystemTemplateBundleId", null);
  });

  it("다른 이름으로 저장은 현재 작업의 출처를 이어받는다", async () => {
    const options = createOptions({
      activeUserTemplate: { id: "user-template:1", name: "내 템플릿", createdAt: 1 },
      sourceSystemTemplateBundleId: bundleA,
      saveMode: "saveAs" as const,
    });
    await save(options);

    expect(saveUserTemplate.mock.calls[0][0].id).toBeUndefined();
    expect(lastSavedOrigin()).toBe(bundleA);
  });
});

it("clears an inline name override when saving under another name", async () => {
  const { result } = renderHook(() => {
    const [projectName, setProjectName] = useState<string | null>("이전 이름");
    const [activeUserTemplate, setActiveUserTemplate] = useState<{ id: string; name: string; createdAt: number } | null>(null);
    const persistence = useTemplatePersistence(createOptions({ activeUserTemplate, setActiveUserTemplate, onTemplateSaved: () => setProjectName(null) }) as never);
    return { ...persistence, displayName: projectName ?? activeUserTemplate?.name };
  });
  await act(async () => { await result.current.saveCurrentTemplate(); });
  expect(result.current.displayName).toBe("내 템플릿");
});
