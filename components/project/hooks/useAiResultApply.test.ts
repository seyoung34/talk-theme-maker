// @vitest-environment happy-dom
import { applyDraftCommand } from "@/lib/theme/project/draftCommands";
import * as bubbleRecolor from "@/lib/theme/engineResult/compose/dom/recolorBubbles";
import type { AiProjectState } from "@/lib/theme/engineResult/aiProject";
import { useCallback, useRef, useState } from "react";
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import fixture from "@/lib/theme/engineResult/fixtures/fake-provider-result.json";
import type { ComposeRoleBubblesFn } from "@/lib/theme/engineResult/applyToEditor";
import { composedBubblesToRoleDraft } from "@/lib/theme/engineResult/compose/roleDraftPatch";
import { defaultSideConfig, toDesignSpec } from "@/lib/theme/engineResult/compose/config";
import { bubbleRole, type GeneratedBubble, type GeneratedBubbleSet } from "@/lib/theme/engineResult/compose/dom/generate";
import { listSlotAssetPaths, parseEngineResultManifest, type EngineResultManifest } from "@/lib/theme/engineResult/manifest";
import { createEmptyThemeDraft, type ThemeDraft } from "@/lib/theme/project/draft";
import { createRoleDraftFromView } from "@/lib/theme/role/editorState";
import { projectDraftToPlatform } from "@/lib/theme/role/projection";
import { getThemeSlots, getThemeTemplate, type ThemeTemplateId } from "@/lib/theme/templates";
import type { BubbleGeometry, ThemePlatform } from "@/lib/theme/types";
import { useRoleEditorState } from "./useRoleEditorState";
import { useAiResultApply } from "./useAiResultApply";
import { useEditorHistory } from "./useEditorHistory";

function loadFixtureManifest(): EngineResultManifest {
  const parsed = parseEngineResultManifest(structuredClone(fixture));
  if (!parsed.ok) throw new Error(parsed.issues.join("\n"));
  return parsed.manifest;
}

function filesOf(manifest: EngineResultManifest): Map<string, Blob> {
  const sizes = new Map(manifest.assets.map((asset) => [asset.path, asset.bytes]));
  const paths = new Set<string>([
    ...listSlotAssetPaths(manifest, "ios"),
    ...listSlotAssetPaths(manifest, "android"),
  ]);
  return new Map([...paths].map((path) => [path, new Blob([new Uint8Array(sizes.get(path) ?? 0)])]));
}

function fakeComposedBubbleSet(): GeneratedBubbleSet {
  const geometry: BubbleGeometry = {
    stretch: { x: 40, y: 30 },
    contentInsets: { top: 10, right: 12, bottom: 10, left: 12 },
  };
  const decoMe = new File(["deco-me"], "deco-me.png", { type: "image/png" });
  const decoYou = new File(["deco-you"], "deco-you.png", { type: "image/png" });
  const bubbles: GeneratedBubble[] = (["me", "you"] as const).flatMap((side) =>
    (["first", "group"] as const).map((variant) => {
      const role = bubbleRole(side, variant);
      const file = new File(["bubble"], `ios-${role}.png`, { type: "image/png" });
      return {
        role,
        side,
        variant,
        file,
        geometry,
        asset: { platform: "ios", role, variant, file, geometry },
        warnings: [],
        geometryErrors: [],
        assetWarnings: [],
        fit: { canvasBefore: { width: 250, height: 230 }, canvasAfter: { width: 250, height: 230 }, stretchSource: "auto" },
      };
    }),
  );
  return {
    bubbles,
    recipes: {
      me: toDesignSpec("me", { ...defaultSideConfig("me"), decorationFile: decoMe }),
      you: toDesignSpec("you", { ...defaultSideConfig("you"), decorationFile: decoYou }),
    },
    decorationSources: {
      me: { "builder-deco-me": decoMe },
      you: { "builder-deco-you": decoYou },
    },
    textColor: { me: "#111111", you: "#222222" },
  };
}

function renderApplyHarness(options?: {
  initialPlatform?: ThemePlatform;
  initialDraft?: ThemeDraft;
  roleDraftEnabled?: boolean;
  busy?: boolean;
  initialAiProject?: AiProjectState;
  staged?: Parameters<typeof useAiResultApply>[0]["staged"];
  composeBubbles?: ComposeRoleBubblesFn;
  onRevisionApplied?: Parameters<typeof useAiResultApply>[0]["onRevisionApplied"];
}) {
  const roleDraftEnabled = options?.roleDraftEnabled ?? true;
  const flushAutosave = vi.fn(async (): Promise<unknown> => ({ ok: true }));
  const initialPlatform = options?.initialPlatform ?? "ios";
  const initialDraft = options?.initialDraft ?? createEmptyThemeDraft();

  const rendered = renderHook(
    ({ busy, templateId }: { busy: boolean; templateId: ThemeTemplateId }) => {
      const [platform, setPlatform] = useState<ThemePlatform>(initialPlatform);
      const [draft, setDraft] = useState<ThemeDraft>(initialDraft);
      const draftRef = useRef(draft);
      draftRef.current = draft;

      const getDraft = useCallback(() => draftRef.current, []);
      const replaceDraft = useCallback((next: ThemeDraft) => {
        draftRef.current = next;
        setDraft(next);
      }, []);

      const isBusy = useCallback(() => busy, [busy]);

      const roleEditor = useRoleEditorState({
        enabled: roleDraftEnabled,
        platform,
        setPlatform,
        draft,
        getDraft,
        replaceDraft,
        guard: {
          ready: true,
          activeSystemTemplate: false,
          activeUserTemplate: false,
        },
        isBusy,
      });

      // Initialize seed once for tests with custom initialDraft
      const seededOnceRef = useRef(false);
      if (!seededOnceRef.current && roleDraftEnabled) {
        seededOnceRef.current = true;
        const initialRole = createRoleDraftFromView(initialDraft, initialPlatform, templateId);
        roleEditor.seedRoleDraft(initialRole);
      }

      const beginHistoryRef = useRef<() => () => unknown>(undefined);
      const [aiProject, setAiProject] = useState<AiProjectState | undefined>(options?.initialAiProject);
      const aiApply = useAiResultApply({
        staged: options?.staged,
        aiProject, onAiProjectChange: setAiProject,
        roleDraftEnabled,
        platform,
        templateId,
        isBusy,
        getRoleDraft: roleEditor.getRoleDraft,
        seedRoleDraft: roleEditor.seedRoleDraft,
        replaceDraft,
        flushAutosave,
        beginHistory: () => beginHistoryRef.current!(),
        composeBubbles: options?.composeBubbles,
        onRevisionApplied: options?.onRevisionApplied,
      });
      const history = useEditorHistory({
        getDraft, replaceDraft, getRoleDraft: roleEditor.getRoleDraft, seedRoleDraft: roleEditor.seedRoleDraft,
        getAiProject: () => aiProject, changeAiProject: setAiProject, isBlocked: () => false, onRestored: () => {},
      });
      beginHistoryRef.current = history.begin;

      return {
        platform,
        draft,
        roleDraft: roleEditor.roleDraft,
        replaceDraft,
        switchPlatform: roleEditor.switchPlatform,
        aiApply,
        aiProject,
        history,
      };
    },
    {
      initialProps: {
        busy: options?.busy ?? false,
        templateId: "basic" as ThemeTemplateId,
      },
    },
  );

  return { ...rendered, flushAutosave };
}

describe("useAiResultApply (S2 + S3)", () => {
  it("AI 결과 적용은 히스토리 한 단계다. 이전으로 초안·AI 연결이 돌아가고 다음으로 다시 적용된다", async () => {
    const manifest = loadFixtureManifest();
    const composedSet = fakeComposedBubbleSet();
    const composeBubbles: ComposeRoleBubblesFn = vi.fn<ComposeRoleBubblesFn>(async (draft) => ({ ok: true as const, draft: composedBubblesToRoleDraft(draft, composedSet) }));
    const { result } = renderApplyHarness({ composeBubbles });
    const before = result.current.draft;
    await act(async () => { await result.current.aiApply.applyEngineResult(manifest, filesOf(manifest)); });
    const applied = result.current.draft;
    expect(result.current.history.canUndo).toBe(true);

    act(() => { result.current.history.undo(); });
    expect(result.current.draft.uploads).toEqual(before.uploads);
    expect(result.current.draft.colors).toEqual(before.colors);
    expect(result.current.aiProject).toBeUndefined();
    expect(result.current.history.canUndo).toBe(false);

    act(() => { result.current.history.redo(); });
    expect(result.current.draft.uploads).toEqual(applied.uploads);
    expect(result.current.draft.colors).toEqual(applied.colors);
    expect(result.current.aiProject?.jobId).toBe(manifest.jobId);
  });

  it("restores server history with the applied manifest revision and a fresh baseline", async () => {
    const manifest = loadFixtureManifest();
    manifest.revision = 3;
    const thread = [{ id: "r1", at: "2026-12-19T00:00:00Z", kind: "user" as const, text: "배경 수정" }];
    const { result } = renderApplyHarness({ composeBubbles: async draft => ({ ok: true, draft }) });
    await act(async () => { await result.current.aiApply.applyEngineResult(manifest, filesOf(manifest), { prompt: "처음 요청", thread }); });
    expect(result.current.aiProject).toMatchObject({ prompt: "처음 요청", thread, appliedRevision: 3, jobId: manifest.jobId });
    expect(Object.keys(result.current.aiProject!.baseline).length).toBeGreaterThan(0);
  });

  it("switches only the chat background using staged files and persists the selected id", async () => {
    const manifest = loadFixtureManifest();
    const original = manifest.slots.ios.find(slot => slot.role === "chat_background" && "assetPath" in slot);
    if (!original || !("assetPath" in original)) throw new Error("missing background");
    manifest.plan.backgroundDefault = "background-1";
    manifest.backgroundCandidates = [
      { id: "background-1", source: "code", status: "ready", assetPath: original.assetPath },
      { id: "background-2", source: "ai", status: "ready", assetPath: "ai.png" },
    ];
    manifest.assets.push({ ...manifest.assets.find(asset => asset.path === original.assetPath)!, path: "ai.png" });
    const files = filesOf(manifest);
    files.set("ai.png", new Blob(["ai"], { type: "image/png" }));
    const staged = { source: "engine" as const, jobId: manifest.jobId, title: "test", manifest, files };
    const { result } = renderApplyHarness({ staged, composeBubbles: async draft => ({ ok: true, draft }) });
    await act(async () => { await result.current.aiApply.applyEngineResult(manifest, files); });
    const main = result.current.roleDraft?.uploads.main_background;
    await act(async () => { expect(await result.current.aiApply.selectBackground("background-2")).toEqual({ ok: true }); });
    expect(result.current.roleDraft?.uploads.main_background).toEqual(main);
    expect(result.current.roleDraft?.uploads.chat_background?.[0].file?.name).toBe("background-2.png");
    for (const platform of ["ios", "android"] as const) {
      const projected = projectDraftToPlatform(result.current.roleDraft!, platform).draft;
      const slot = getThemeSlots(platform).find(item => item.role === "chat_background")!;
      const upload = projected.uploads[slot.id]?.find(entry => entry.id === projected.candidateSelections[slot.id]);
      expect(upload?.file?.name).toBe("background-2.png");
    }
    expect(result.current.aiProject?.applied?.background).toBe("background-2");
    await act(async () => { expect(await result.current.aiApply.selectBackground("background-1")).toEqual({ ok: true }); });
    expect(result.current.roleDraft?.uploads.main_background).toEqual(main);
    expect(result.current.aiProject?.applied?.background).toBe("background-1");
  });
  it("applies engine result via seedRoleDraft + replaceDraft + flushAutosave and preserves values across iOS <-> Android roundtrip", async () => {
    const manifest = loadFixtureManifest();
    const files = filesOf(manifest);
    const composedSet = fakeComposedBubbleSet();
    const composeBubbles: ComposeRoleBubblesFn = vi.fn<ComposeRoleBubblesFn>(async (draft) => ({
      ok: true as const,
      draft: composedBubblesToRoleDraft(draft, composedSet),
    }));

    const { result, flushAutosave } = renderApplyHarness({ initialPlatform: "ios", composeBubbles });

    let outcome: Awaited<ReturnType<typeof result.current.aiApply.applyEngineResult>> | undefined;
    await act(async () => {
      outcome = await result.current.aiApply.applyEngineResult(manifest, files);
    });

    expect(outcome?.ok).toBe(true);
    if (!outcome?.ok) return;
    expect(outcome.summary.bubbleFallback).toBeNull();
    expect(outcome.summary.report.needsResize.map((entry) => entry.role).sort()).toEqual(["profile_image_1", "theme_icon"]);
    expect(flushAutosave).toHaveBeenCalledTimes(1);

    const iosSlots = getThemeSlots("ios");
    const myBubbleIosSlot = iosSlots.find((s) => s.role === "bubble_me_1")!;
    expect(result.current.draft.uploads[myBubbleIosSlot.id]?.[0]?.file?.name).toBe("ios-bubble_me_1.png");
    expect(result.current.draft.bubbleGeometry[myBubbleIosSlot.id]).toBeDefined();

    const iosDraftBeforeSwitch = result.current.draft;

    // Switch iOS -> Android -> iOS and verify canonical values are preserved
    act(() => {
      const switched = result.current.switchPlatform("android");
      expect(switched).toEqual({ ok: true });
    });
    expect(result.current.platform).toBe("android");
    const androidSlots = getThemeSlots("android");
    const androidThemeIcon = androidSlots.find((s) => s.role === "theme_icon")!;
    expect(result.current.draft.uploads[androidThemeIcon.id]).toHaveLength(1);

    act(() => {
      const switchedBack = result.current.switchPlatform("ios");
      expect(switchedBack).toEqual({ ok: true });
    });
    expect(result.current.platform).toBe("ios");
    expect(result.current.draft.colors).toEqual(iosDraftBeforeSwitch.colors);
    expect(Object.keys(result.current.draft.uploads).sort()).toEqual(Object.keys(iosDraftBeforeSwitch.uploads).sort());
    expect(result.current.draft.uploads[myBubbleIosSlot.id]?.[0]?.file?.name).toBe("ios-bubble_me_1.png");
  });

  it("applies non-bubble assets on bubble compose failure, sets bubbleFallback, and retries successfully", async () => {
    const manifest = loadFixtureManifest();
    const files = filesOf(manifest);
    const composedSet = fakeComposedBubbleSet();
    let shouldFail = true;
    const composeBubbles: ComposeRoleBubblesFn = vi.fn<ComposeRoleBubblesFn>(async (draft) => {
      if (shouldFail) {
        return { ok: false as const, issues: ["말풍선 캔버스 합성 실패"] };
      }
      return { ok: true as const, draft: composedBubblesToRoleDraft(draft, composedSet) };
    });

    const { result, flushAutosave } = renderApplyHarness({ initialPlatform: "ios", composeBubbles });

    await act(async () => {
      const outcome = await result.current.aiApply.applyEngineResult(manifest, files);
      expect(outcome.ok).toBe(true);
    });

    // Non-bubble role (e.g. theme_icon) was applied despite bubble failure
    const iosSlots = getThemeSlots("ios");
    const themeIconSlot = iosSlots.find((s) => s.role === "theme_icon")!;
    const bubbleSlot = iosSlots.find((s) => s.role === "bubble_me_1")!;
    expect(result.current.draft.uploads[themeIconSlot.id]).toHaveLength(1);
    expect(result.current.draft.uploads[bubbleSlot.id]).toBeUndefined();
    expect(result.current.aiApply.bubbleFallback).toEqual({
      issues: ["말풍선 캔버스 합성 실패"],
      canRetry: true,
    });
    expect(flushAutosave).toHaveBeenCalledTimes(1);

    // Retry bubble compose and succeed
    shouldFail = false;
    await act(async () => {
      const retryOutcome = await result.current.aiApply.retryBubbleCompose();
      expect(retryOutcome).toEqual({ ok: true });
    });

    expect(result.current.aiApply.bubbleFallback).toBeNull();
    expect(result.current.draft.uploads[bubbleSlot.id]?.[0]?.file?.name).toBe("ios-bubble_me_1.png");
    expect(result.current.draft.uploads[themeIconSlot.id]).toHaveLength(1);
    expect(flushAutosave).toHaveBeenCalledTimes(2);
  });

  it("rejects applyEngineResult when roleDraftEnabled is false or isBusy is true", async () => {
    const manifest = loadFixtureManifest();
    const files = filesOf(manifest);

    const disabledHarness = renderApplyHarness({ roleDraftEnabled: false });
    await act(async () => {
      const outcome = await disabledHarness.result.current.aiApply.applyEngineResult(manifest, files);
      expect(outcome).toEqual({ ok: false, reason: "disabled" });
    });
    expect(disabledHarness.flushAutosave).not.toHaveBeenCalled();

    const busyHarness = renderApplyHarness({ roleDraftEnabled: true, busy: true });
    await act(async () => {
      const outcome = await busyHarness.result.current.aiApply.applyEngineResult(manifest, files);
      expect(outcome).toEqual({ ok: false, reason: "busy" });
    });
    expect(busyHarness.flushAutosave).not.toHaveBeenCalled();
  });
});

it("first apply records provenance", async () => {
  const { result } = renderApplyHarness();
  const manifest = loadFixtureManifest();
  await act(async () => { await result.current.aiApply.applyEngineResult(manifest, filesOf(manifest), { prompt: "저장된 프롬프트", quality: 3 }); });
  expect(result.current.aiProject).toMatchObject({ prompt: "저장된 프롬프트", quality: 3 });
  expect(result.current.aiProject?.jobId).toBe(manifest.jobId);
});

it("revision apply keeps locally modified baseline protected across revisions", async () => {
  const onRevisionApplied = vi.fn();
  const { result } = renderApplyHarness({ onRevisionApplied });
  const manifest = loadFixtureManifest();
  const files = filesOf(manifest);
  await act(async () => { await result.current.aiApply.applyEngineResult(manifest, files, { prompt: "최초 생성 요청" }); });
  const revision = { instruction: "배경만 수정", id: "rev-2", state: "succeeded" as const, targets: ["background" as const], preserved: [], createdAt: new Date().toISOString(), imageCalls: 0, failures: [], noticesKo: [], baseManifestRevision: manifest.revision };
  const staged = { jobId: manifest.jobId, manifest: { ...manifest, revision: manifest.revision + 1 }, files, changedSlotIds: manifest.slots.android.filter(s => s.role === "chat_background").map(s => s.slotId), since: manifest.revision, revision };
  await act(async () => { expect((await result.current.aiApply.applyEngineRevision(staged, { overwriteRoles: [] })).ok).toBe(true); });
  expect(result.current.aiProject?.appliedRevision).toBe(manifest.revision + 1);
  expect(result.current.aiProject?.prompt).toBe("최초 생성 요청");
  expect(onRevisionApplied).toHaveBeenCalledOnce();
  expect(onRevisionApplied.mock.calls[0][2]).toContain("chat_background");
});

it("resets an edited color to the latest revision original", async () => {
  const { result } = renderApplyHarness();
  const manifest = loadFixtureManifest();
  const files = filesOf(manifest);
  await act(async () => { await result.current.aiApply.applyEngineResult(manifest, files); });
  const role = "chat_bubble_me_selected_color" as const;
  const revised = structuredClone(manifest);
  revised.revision += 1;
  for (const platform of ["android", "ios"] as const) revised.slots[platform] = revised.slots[platform].map(slot => slot.role === role && slot.kind === "color" && slot.status === "color" ? { ...slot, hex: "#456789" } : slot);
  const slot = getThemeSlots("ios").find(slot => slot.role === role)!;
  const revision = { instruction: "색 수정", id: "rev-color", state: "succeeded" as const, targets: ["character" as const], preserved: [], createdAt: new Date().toISOString(), imageCalls: 0, failures: [], noticesKo: [], baseManifestRevision: manifest.revision };
  await act(async () => { await result.current.aiApply.applyEngineRevision({ jobId: manifest.jobId, manifest: revised, files, changedSlotIds: [slot.id], since: manifest.revision, revision }, { overwriteRoles: [role] }); });
  const ctx = { slots: getThemeSlots("ios"), templateId: "basic" as const, template: getThemeTemplate("basic"), platform: "ios" as const, now: 1 };
  act(() => result.current.replaceDraft(applyDraftCommand(result.current.draft, { type: "set-color", slotId: slot.id, value: "#abcdef" }, ctx).draft));
  await act(async () => { await result.current.aiApply.resetAiRole(role); });
  expect(result.current.roleDraft?.colors[role]?.toLowerCase()).toBe("#456789");
});

it("keeps a user mode when the revision repeats the original mode, and applies a changed AI mode", async () => {
  const { result } = renderApplyHarness();
  const manifest = loadFixtureManifest();
  manifest.plan.mode = "light";
  const files = filesOf(manifest);
  await act(async () => { await result.current.aiApply.applyEngineResult(manifest, files); });
  act(() => result.current.replaceDraft({ ...result.current.draft, themeMode: "dark" }));
  const revision = { instruction: "배경 수정", id: "rev-mode", state: "succeeded" as const, targets: ["background" as const], preserved: [], createdAt: new Date().toISOString(), imageCalls: 0, failures: [], noticesKo: [], baseManifestRevision: manifest.revision };
  const staged = { jobId: manifest.jobId, manifest: { ...manifest, revision: manifest.revision + 1 }, files, changedSlotIds: manifest.slots.ios.filter(s => s.role === "chat_background").map(s => s.slotId), since: manifest.revision, revision };
  await act(async () => { await result.current.aiApply.applyEngineRevision(staged, { overwriteRoles: [] }); });
  expect(result.current.draft.themeMode).toBe("dark");
  act(() => result.current.replaceDraft({ ...result.current.draft, themeMode: "light" }));
  const changed = { ...staged, manifest: { ...staged.manifest, revision: manifest.revision + 2, plan: { ...manifest.plan, mode: "dark" as const } } };
  await act(async () => { await result.current.aiApply.applyEngineRevision(changed, { overwriteRoles: [] }); });
  expect(result.current.draft.themeMode).toBe("dark");
});

it("protects operator edits on first apply, supports keep/overwrite and auto reset", async () => {
  const manifest = loadFixtureManifest();
  const files = filesOf(manifest);
  const initial = createEmptyThemeDraft();
  const colorSlot = getThemeSlots("ios").find(s => s.role === "chat_background_color")!;
  initial.colors[colorSlot.id] = "#abcdef";
  initial.setBy = { chat_background_color: "operator" };
  const { result, flushAutosave } = renderApplyHarness({ initialDraft: initial, composeBubbles: async draft => ({ ok: true, draft }) });
  await act(async () => {
    expect(await result.current.aiApply.applyEngineResult(manifest, files)).toMatchObject({ ok: false, reason: "comparison" });
  });
  expect(flushAutosave).not.toHaveBeenCalled();
  await act(async () => {
    expect((await result.current.aiApply.applyEngineResult(manifest, files, { overwriteRoles: [] })).ok).toBe(true);
  });
  expect(result.current.roleDraft?.colors.chat_background_color).toBe("#abcdef");
  expect(result.current.roleDraft?.setBy?.chat_background_color).toBe("operator");
  expect(result.current.aiApply.canResetAiRole("chat_background_color")).toBe(true);
  await act(async () => { await result.current.aiApply.resetAiRole("chat_background_color"); });
  expect(result.current.roleDraft?.setBy?.chat_background_color).toBe("auto");
  expect(result.current.roleDraft?.colors.chat_background_color).not.toBe("#abcdef");
  act(() => { result.current.replaceDraft({ ...result.current.draft, colors: { ...result.current.draft.colors, [colorSlot.id]: "#abcdef" }, setBy: { ...result.current.draft.setBy, chat_background_color: "operator" } }); });
  await act(async () => { await result.current.aiApply.applyEngineResult(manifest, files, { overwriteRoles: ["chat_background_color"] }); });
  expect(result.current.roleDraft?.colors.chat_background_color).not.toBe("#abcdef");
  expect(result.current.roleDraft?.setBy?.chat_background_color).toBe("auto");
});

it.each(["conflict", "stale"])("reports %s autosave without claiming apply succeeded", async status => {
  const { result, flushAutosave } = renderApplyHarness({ composeBubbles: async draft => ({ ok: true, draft }) });
  flushAutosave.mockResolvedValue(status);
  const manifest = loadFixtureManifest();
  await act(async () => {
    const outcome = await result.current.aiApply.applyEngineResult(manifest, filesOf(manifest));
    expect(outcome).toMatchObject({ ok: false, reason: "autosave", applied: true, issues: [expect.stringContaining("다른 탭에서 변경되어")] });
  });
  // 저장은 실패했어도 메모리상 적용은 끝났고 되돌리기 스냅샷도 있다.
});

it("exposes the reset button from state right after apply", async () => {
  const manifest = loadFixtureManifest();
  const files = filesOf(manifest);
  const initial = createEmptyThemeDraft();
  const colorSlot = getThemeSlots("ios").find(s => s.role === "chat_background_color")!;
  initial.colors[colorSlot.id] = "#abcdef";
  initial.setBy = { chat_background_color: "operator" };
  const { result } = renderApplyHarness({ initialDraft: initial, composeBubbles: async draft => ({ ok: true, draft }) });
  expect(result.current.aiApply.canResetAiRole("chat_background_color")).toBe(false);
  await act(async () => { await result.current.aiApply.applyEngineResult(manifest, files, { overwriteRoles: [] }); });
  expect(result.current.aiApply.canResetAiRole("chat_background_color")).toBe(true);
});

it("rechecks edits made while first-result assembly is running", async () => {
  let finish!: () => void;
  const gate = new Promise<void>(resolve => { finish = resolve; });
  const { result } = renderApplyHarness({ composeBubbles: async draft => { await gate; return { ok: true, draft }; } });
  const manifest = loadFixtureManifest();
  let applying!: ReturnType<typeof result.current.aiApply.applyEngineResult>;
  act(() => { applying = result.current.aiApply.applyEngineResult(manifest, filesOf(manifest)); });
  act(() => { result.current.replaceDraft({ ...result.current.draft, setBy: { chat_background_color: "operator" } }); });
  await act(async () => { finish(); expect(await applying).toMatchObject({ ok: false, reason: "comparison" }); });
});

it("restores one operator role from the reloaded staged AI result", async () => {
  const manifest = loadFixtureManifest();
  const initial = createEmptyThemeDraft();
  const slot = getThemeSlots("ios").find(s => s.role === "chat_background_color")!;
  initial.colors[slot.id] = "#abcdef";
  initial.setBy = { chat_background_color: "operator" };
  const ai = { schema: 1 as const, jobId: manifest.jobId, appliedRevision: manifest.revision, baseline: {}, appliedAt: new Date().toISOString() };
  const { result } = renderApplyHarness({ initialDraft: initial, initialAiProject: ai, staged: { source: "engine", jobId: manifest.jobId, manifest, title: "cat", files: filesOf(manifest) }, composeBubbles: async draft => ({ ok: true, draft }) });
  expect(result.current.aiApply.canResetAiRole("chat_background_color")).toBe(true);
  await act(async () => { expect((await result.current.aiApply.resetAiRole("chat_background_color")).ok).toBe(true); });
  expect(result.current.roleDraft?.setBy?.chat_background_color).toBe("auto");
  expect(result.current.roleDraft?.colors.chat_background_color).not.toBe("#abcdef");
});


it.each([false, true])("revision recoloring excludes kept bubble roles and isolates render failure=%s", async (failRecolor) => {
  const manifest = loadFixtureManifest();
  const files = filesOf(manifest);
  const composeBubbles: ComposeRoleBubblesFn = async draft => ({ ok: true, draft: composedBubblesToRoleDraft(draft, fakeComposedBubbleSet()) });
  const { result } = renderApplyHarness({ composeBubbles });
  await act(async () => { expect((await result.current.aiApply.applyEngineResult(manifest, files)).ok).toBe(true); });
  const before = result.current.draft;
  await act(async () => { result.current.replaceDraft({ ...before, setBy: { ...before.setBy, bubble_you_1: "operator" }, bubbleBodyStyle: { me: { fill: "#123456" } } }); });
  const originalAppliedSelection = result.current.roleDraft!.selections.bubble_me_1;
  const protectedUploads = result.current.roleDraft!.uploads.bubble_you_1;
  const protectedSelection = result.current.roleDraft!.selections.bubble_you_1;
  const guard = vi.spyOn(bubbleRecolor, "canRecolorBubbles").mockReturnValue(true);
  const recolor = vi.spyOn(bubbleRecolor, "recolorBubbles").mockImplementation(async draft => {
    if (failRecolor) throw new Error("canvas failed");
    return draft;
  });
  try {
    const revision = { instruction: "캐릭터 수정", id: "rev-colors", state: "succeeded" as const, targets: ["character" as const], preserved: [], createdAt: new Date().toISOString(), imageCalls: 0, failures: [], noticesKo: [], baseManifestRevision: manifest.revision };
    const staged = { jobId: manifest.jobId, manifest: { ...manifest, revision: manifest.revision + 1 }, files, changedSlotIds: manifest.slots.android.filter(s => s.role.startsWith("bubble_")).map(s => s.slotId), since: manifest.revision, revision };
    await act(async () => { expect((await result.current.aiApply.applyEngineRevision(staged, { overwriteRoles: [] })).ok).toBe(true); });
    expect(recolor).toHaveBeenCalledOnce();
    expect(recolor.mock.calls[0][2]).toEqual(expect.arrayContaining(["bubble_me_1", "bubble_me_2", "bubble_you_2"]));
    expect(recolor.mock.calls[0][2]).not.toContain("bubble_you_1");
    expect(result.current.roleDraft!.uploads.bubble_you_1).toEqual(protectedUploads);
    expect(result.current.roleDraft!.selections.bubble_you_1).toBe(protectedSelection);
    expect(result.current.roleDraft!.setBy?.bubble_you_1).toBe("operator");
    expect(result.current.aiProject?.appliedRevision).toBe(manifest.revision + 1);
    expect(result.current.roleDraft!.selections.bubble_me_1).not.toBe(originalAppliedSelection);
    expect(result.current.roleDraft!.bubble.bodyStyle).toEqual({ me: { fill: "#123456" } });
  } finally { guard.mockRestore(); recolor.mockRestore(); }
});


it.each([-1, 0, 1])("clears dismissed history only when the applied revision reaches it: %s", async offset => {
 const manifest = loadFixtureManifest();
 const appliedRevision = manifest.revision + 2;
 const dismissedRevision = { id: "dismissed", revision: appliedRevision + offset, since: manifest.revision, slotIds: [] };
 const { result, unmount } = renderApplyHarness({ initialAiProject: { schema: 1, jobId: manifest.jobId, appliedRevision: manifest.revision, appliedAt: new Date().toISOString(), baseline: {}, dismissedRevision }, composeBubbles: async draft => ({ ok: true, draft }) });
 const revision = { id: "new", state: "succeeded" as const, targets: [], preserved: [], createdAt: new Date().toISOString(), imageCalls: 0, failures: [], noticesKo: [], baseManifestRevision: manifest.revision };
 const staged = { jobId: manifest.jobId, manifest: { ...manifest, revision: appliedRevision }, files: filesOf(manifest), changedSlotIds: [], since: manifest.revision, revision };
 await act(async () => { expect((await result.current.aiApply.applyEngineRevision(staged, { overwriteRoles: [] })).ok).toBe(true); });
 expect(result.current.aiProject?.dismissedRevision).toEqual(offset > 0 ? dismissedRevision : undefined);
 unmount();
});

it("keeps AI colour seeds only while the AI main background is used, and returns them when it is restored", async () => {
  const base = loadFixtureManifest();
  const manifest = { ...base, colorIntent: { schema: 1 as const, seeds: { accent: "#ff6f91" }, overrides: [] } };
  const files = filesOf(manifest);
  const backgroundSlot = getThemeSlots("ios").find((slot) => slot.role === "main_background")!;
  const { result } = renderApplyHarness({ composeBubbles: async draft => ({ ok: true, draft }) });
  await act(async () => { expect((await result.current.aiApply.applyEngineResult(manifest, files)).ok).toBe(true); });
  expect(result.current.roleDraft?.colorSeeds?.accent).toBe("#ff6f91");

  const entry = { id: `${backgroundSlot.id}:upload:mine`, file: new File(["mine"], "mine.png"), source: "user" as const };
  const ctx = { slots: getThemeSlots("ios"), templateId: "basic" as const, template: getThemeTemplate("basic"), platform: "ios" as const, now: 1 };
  act(() => { result.current.replaceDraft(applyDraftCommand(result.current.draft, { type: "add-upload", slotId: backgroundSlot.id, entry, clearStaleBubbleEdits: false }, ctx).draft); });
  expect(result.current.roleDraft).not.toHaveProperty("colorSeeds");

  await act(async () => { expect((await result.current.aiApply.applyEngineResult(manifest, files, { overwriteRoles: [] })).ok).toBe(true); });
  expect(result.current.roleDraft?.uploads.main_background?.some((upload) => upload.file === entry.file)).toBe(true);
  expect(result.current.roleDraft?.colorSeeds).toBeUndefined();

  await act(async () => { await result.current.aiApply.resetAiRole("main_background"); });
  expect(result.current.roleDraft?.colorSeeds?.accent).toBe("#ff6f91");
});
