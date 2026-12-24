import { useAiJob, type AiPartialPreview } from "@/components/project/hooks/useAiJob";
import { cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { AiResultGallery, formatGalleryFallbackNotice } from "./AiResultGallery";

afterEach(cleanup);

it("preserves all 27 gallery labels independently of comparison wording", async () => {
  const labels = [
    ["bubble_me_1", "나의 첫 말풍선"],
    ["bubble_me_2", "나의 이어진 말풍선"],
    ["bubble_you_1", "상대 첫 말풍선"],
    ["bubble_you_2", "상대 이어진 말풍선"],
    ["tab_icon_friends", "친구"],
    ["tab_icon_friends_focused", "친구"],
    ["tab_icon_chats", "채팅"],
    ["tab_icon_chats_focused", "채팅"],
    ["tab_icon_now", "지금"],
    ["tab_icon_now_focused", "지금"],
    ["tab_icon_shopping", "쇼핑"],
    ["tab_icon_shopping_focused", "쇼핑"],
    ["tab_icon_more", "더보기"],
    ["tab_icon_more_focused", "더보기"],
    ["main_background", "메인 배경"],
    ["chat_background", "채팅 배경"],
    ["profile_image_1", "프로필"],
    ["theme_icon", "테마 아이콘"],
    ["passcode_background", "잠금화면"],
    ["passcode_indicator_1", "잠금 표시 1"],
    ["passcode_indicator_1_checked", "잠금 표시 1"],
    ["passcode_indicator_2", "잠금 표시 2"],
    ["passcode_indicator_2_checked", "잠금 표시 2"],
    ["passcode_indicator_3", "잠금 표시 3"],
    ["passcode_indicator_3_checked", "잠금 표시 3"],
    ["passcode_indicator_4", "잠금 표시 4"],
    ["passcode_indicator_4_checked", "잠금 표시 4"],
  ] as const;
  const partial: AiPartialPreview = {
    ready: labels.map(([role]) => ({
      role, group: "kit", slotIds: [], assetPath: `${role}.png`, assetId: role,
      sha256: role, bytes: 1, width: 1, height: 1,
    })),
    files: new Map(labels.map(([role]) => [`${role}.png`, new Blob([role])])),
  };
  const { result } = renderHook(() => useAiJob({ enabled: false }));
  const { container } = render(<AiResultGallery
    aiJob={{ ...result.current, partial }}
    applying={false}
    canUndoAiApply={false}
    bubbleFallback={null}
    handleUndo={vi.fn(async () => {})}
    handleRetryBubbleCompose={vi.fn(async () => {})}
    setPreviewImage={vi.fn()}
  />);

  await waitFor(() => {
    expect(Array.from(container.querySelectorAll(".tt-ai-gallery-label"), label => label.textContent))
      .toEqual(labels.map(([, label]) => label));
  });
});

it("opens bubble color editing from floating card pencils without opening preview", async () => {
 const { loadFixtureEngineResult } = await import("@/lib/theme/engineResult/client");
 const { createEmptyRoleDraft } = await import("@/lib/theme/role/projection");
 const { createBubbleFamilyDesignSpec } = await import("@/lib/theme/bubbleBuilder/geometry");
 const fixture = loadFixtureEngineResult();
 const draft = createEmptyRoleDraft();
 const roles = ["bubble_me_1", "bubble_me_2", "bubble_you_1", "bubble_you_2"] as const;
 for (const role of roles) { const spec = createBubbleFamilyDesignSpec(role.includes("_me_") ? "me" : "you"); spec.design.variants = { first: {}, group: {} }; draft.bubble.designs[role] = spec; fixture.files.set(`${role}.png`, new Blob([role])); }
 fixture.manifest.slots.ios = roles.map(role => ({ role, status: "generated", assetPath: `${role}.png` })) as typeof fixture.manifest.slots.ios;
 const { result } = renderHook(() => useAiJob({ enabled: false }));
 const edit = vi.fn(), preview = vi.fn();
 render(<AiResultGallery aiJob={{ ...result.current, staged: { ...fixture, source: "engine", jobId: fixture.manifest.jobId, title: "test" } }} currentRoleDraft={draft} platform="ios" onBubbleEdit={edit} applying={false} canUndoAiApply={false} bubbleFallback={null} handleUndo={vi.fn()} handleRetryBubbleCompose={vi.fn()} setPreviewImage={preview} />);
 expect(await screen.findByRole("heading", { name: "말풍선" })).toBeTruthy();
 fireEvent.click(await screen.findByRole("button", { name: "나의 첫 말풍선 색 바꾸기" }));
 expect(edit).toHaveBeenCalledWith("bubble_me_1");
 fireEvent.click(await screen.findByRole("button", { name: "상대 이어진 말풍선 색 바꾸기" }));
 expect(edit).toHaveBeenCalledWith("bubble_you_2");
 expect(edit).toHaveBeenCalledTimes(2);
 expect(preview).not.toHaveBeenCalled();
});

it("distinguishes completed thumbnails from pending skeleton placeholders while generating", async () => {
  const partial: AiPartialPreview = {
    ready: [{
      role: "chat_background",
      group: "background",
      slotIds: [],
      assetPath: "bg.png",
      assetId: "bg",
      sha256: "bg-sha",
      bytes: 1,
      width: 1,
      height: 1,
    }],
    files: new Map([["bg.png", new Blob(["bg"])]]),
  };
  const { result } = renderHook(() => useAiJob({ enabled: false }));
  const { container } = render(
    <AiResultGallery
      aiJob={{ ...result.current, isGenerating: true, partial }}
      applying={false}
      canUndoAiApply={false}
      bubbleFallback={null}
      handleUndo={vi.fn(async () => {})}
      handleRetryBubbleCompose={vi.fn(async () => {})}
      setPreviewImage={vi.fn()}
    />,
  );

  await waitFor(() => {
    expect(container.querySelectorAll('.tt-ai-gallery-card[data-state="ready"]')).toHaveLength(1);
    expect(container.querySelectorAll('.tt-ai-gallery-card[data-state="pending"]')).toHaveLength(2);
  });
  expect(screen.getByLabelText("생성 완료")).toBeTruthy();
  expect(screen.getByLabelText("캐릭터 생성 중")).toBeTruthy();
  expect(screen.getByLabelText("아이콘 · 기타 생성 중")).toBeTruthy();
});

it("shows skeleton placeholders when generating with no partial assets yet", () => {
  const { result } = renderHook(() => useAiJob({ enabled: false }));
  const { container } = render(
    <AiResultGallery
      aiJob={{ ...result.current, isGenerating: true, partial: null }}
      applying={false}
      canUndoAiApply={false}
      bubbleFallback={null}
      handleUndo={vi.fn(async () => {})}
      handleRetryBubbleCompose={vi.fn(async () => {})}
      setPreviewImage={vi.fn()}
    />,
  );

  expect(container.querySelectorAll('.tt-ai-gallery-card[data-state="pending"]')).toHaveLength(3);
  expect(screen.getByText("이미지 생성이 완료되면 순서대로 채워져요.")).toBeTruthy();
});

it("omits fallback banner when all gallery roles succeeded", async () => {
  const { loadFixtureEngineResult } = await import("@/lib/theme/engineResult/client");
  const fixture = loadFixtureEngineResult();
  const { result } = renderHook(() => useAiJob({ enabled: false }));
  const { container } = render(
    <AiResultGallery
      aiJob={{ ...result.current, staged: { ...fixture, source: "engine", jobId: fixture.manifest.jobId, title: "test" } }}
      platform="ios"
      applying={false}
      canUndoAiApply={false}
      bubbleFallback={null}
      handleUndo={vi.fn(async () => {})}
      handleRetryBubbleCompose={vi.fn(async () => {})}
      setPreviewImage={vi.fn()}
    />,
  );

  expect(container.querySelector(".tt-ai-gallery-notice")).toBeNull();
});

it("shows a concise 1-line fallback banner when gallery roles fall back while keeping gallery open", async () => {
  const { loadFixtureEngineResult } = await import("@/lib/theme/engineResult/client");
  const fixture = loadFixtureEngineResult();
  const patchedSlots = fixture.manifest.slots.ios.map((slot) =>
    slot.role === "passcode_background"
      ? { ...slot, status: "app-default" as const }
      : slot.role === "tab_icon_friends"
        ? { ...slot, status: "missing" as const, reason: "timeout" }
        : slot,
  );
  const manifest = {
    ...fixture.manifest,
    slots: { ...fixture.manifest.slots, ios: patchedSlots as typeof fixture.manifest.slots.ios },
  };
  const { result } = renderHook(() => useAiJob({ enabled: false }));
  render(
    <AiResultGallery
      aiJob={{ ...result.current, staged: { ...fixture, manifest, source: "engine", jobId: manifest.jobId, title: "test" } }}
      platform="ios"
      applying={false}
      canUndoAiApply={false}
      bubbleFallback={null}
      handleUndo={vi.fn(async () => {})}
      handleRetryBubbleCompose={vi.fn(async () => {})}
      setPreviewImage={vi.fn()}
    />,
  );

  expect(screen.getByText("탭 아이콘 · 잠금화면 항목은 기본 스타일로 적용됐어요.")).toBeTruthy();
  expect(screen.getByRole("heading", { name: "탭 아이콘" })).toBeTruthy();
});

it("includes bubble fallback and formats 3+ fallback items concisely", () => {
  expect(formatGalleryFallbackNotice([])).toBeNull();
  expect(formatGalleryFallbackNotice(["말풍선"])).toBe("말풍선 항목은 기본 스타일로 적용됐어요.");
  expect(formatGalleryFallbackNotice(["말풍선", "탭 아이콘", "잠금화면"])).toBe(
    "말풍선 · 탭 아이콘 외 1개는 기본 스타일로 적용됐어요.",
  );
});

it.each([[true, ["메인/채팅 배경"]], [false, ["메인 배경", "채팅 배경"]]] as const)("merges backgrounds only while they share an asset: %s", async (shared, expected) => {
  const { loadFixtureEngineResult } = await import("@/lib/theme/engineResult/client");
  const fixture = loadFixtureEngineResult();
  const manifest = structuredClone(fixture.manifest);
  if (!shared) {
    const slot = manifest.slots.ios.find((item) => item.role === "main_background");
    const source = manifest.assets.find((asset) => slot && "assetPath" in slot && asset.path === slot.assetPath)!;
    manifest.assets.push({ ...source, path: "other-main.png", sha256: "f".repeat(64) });
    Object.assign(slot!, { assetPath: "other-main.png" });
    fixture.files.set("other-main.png", new Blob(["other"]));
  }
  const open = vi.fn();
  const { result } = renderHook(() => useAiJob({ enabled: false }));
  render(<AiResultGallery aiJob={{ ...result.current, staged: { ...fixture, manifest, source: "engine", jobId: manifest.jobId, title: "test" } }} platform="ios" applying={false} canUndoAiApply={false} bubbleFallback={null} handleUndo={vi.fn()} handleRetryBubbleCompose={vi.fn()} setPreviewImage={open} />);
  for (const label of expected) fireEvent.click(await screen.findByRole("button", { name: `${label} 크게 보기` }));
  expect(open.mock.calls.map((call) => call[0].label)).toEqual(expected);
});
