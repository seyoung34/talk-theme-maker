// @vitest-environment happy-dom
import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SlotMutationsOptions } from "@/components/project/hooks/useSlotMutations";
import type { AdminAssetCandidate } from "@/lib/theme/adminAssets";
import { createLatestRequestTracker } from "@/lib/theme/project/materializeFile";
import { getThemeSlots, getThemeTemplate } from "@/lib/theme/templates";

const adminAssetToFile = vi.fn();
vi.mock("@/lib/theme/adminAssets", () => ({ adminAssetToFile: (...args: unknown[]) => adminAssetToFile(...args) }));
vi.mock("@/lib/analytics/ga4", () => ({ trackAnalyticsEvent: vi.fn() }));

import { useSlotMutations } from "@/components/project/hooks/useSlotMutations";

const slots = getThemeSlots("android");
const bubbleSlot = slots.find((slot) => slot.role === "bubble_me_1")!;
const pairSlot = slots.find((slot) => slot.role === "bubble_me_2")!;

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}

function asset(id: string): AdminAssetCandidate {
  return { id, label: id } as unknown as AdminAssetCandidate;
}

function setup() {
  const runCommand = vi.fn((command: { type: string }, ctx: unknown) => { void command; void ctx; return { draft: {} as never, touchedRoles: [], effects: [] }; });
  const setNotice = vi.fn();
  const focusSlot = vi.fn();
  const tracker = createLatestRequestTracker();
  const options: SlotMutationsOptions = {
    slots,
    templateId: "basic",
    activeTemplate: getThemeTemplate("basic"),
    platform: "android",
    uploads: {},
    candidateSelections: {},
    bubbleGeometry: {},
    bubbleMarkers: {},
    bubbleInsets: {},
    bubbleStretch: {},
    bubbleFlipX: {},
    selectedSlot: bubbleSlot,
    selectedBubbleSlot: "me",
    adminAssets: [],
    getDraft: () => ({ uploads: {}, candidateSelections: {} }) as never,
    runCommand,
    commandContext: () => ({ slots, templateId: "basic", template: getThemeTemplate("basic"), platform: "android", now: 0 }),
    setNotice,
    clearAutoColorUndo: vi.fn(),
    materialization: {
      uploadRequestTrackerRef: { current: tracker },
      // 실제 `useMaterializationTracker`처럼 같은 슬롯의 진행 중 요청을 무효화한다.
      invalidatePendingSlotUpload: (slotId) => tracker.invalidate(slotId),
      trackPendingSlotRead: vi.fn(),
      runPlatformBound: (task) => task(),
    },
    navigation: { focusSlot, revealSlot: vi.fn() },
    analytics: { scheduleInteractionEvent: vi.fn(), trackFirstValueReached: vi.fn() },
    effects: { onBackgroundSourceChanged: vi.fn(), onLiveBubblePreviewReset: vi.fn(), showManualColorNotice: vi.fn() },
    setPendingBubbleCopy: vi.fn(),
  };
  const view = renderHook(() => useSlotMutations(options));
  return { view, runCommand, setNotice, focusSlot, options };
}

describe("useSlotMutations 비동기 요청 토큰", () => {
  beforeEach(() => adminAssetToFile.mockReset());

  it("추천 에셋 A→B를 연달아 눌러 A가 늦게 끝나도 B 선택이 남는다", async () => {
    const a = deferred<File>();
    const b = deferred<File>();
    adminAssetToFile.mockReturnValueOnce(a.promise).mockReturnValueOnce(b.promise);
    const { view, runCommand } = setup();

    const first = view.result.current.selectAdminAsset(bubbleSlot, asset("asset-a"));
    const second = view.result.current.selectAdminAsset(bubbleSlot, asset("asset-b"));
    b.resolve(new File(["b"], "b.png"));
    await second;
    a.resolve(new File(["a"], "a.png"));
    await first;

    expect(runCommand).toHaveBeenCalledTimes(1);
    expect(runCommand).toHaveBeenCalledWith(expect.objectContaining({ type: "apply-admin-asset", slotId: bubbleSlot.id, entry: expect.objectContaining({ id: "asset-b" }) }), expect.anything());
  });

  it("에셋 변환 중 같은 슬롯에서 다른 후보를 고르면 늦게 끝난 추천 에셋은 적용하지 않는다", async () => {
    const a = deferred<File>();
    adminAssetToFile.mockReturnValueOnce(a.promise);
    const { view, runCommand } = setup();

    const pending = view.result.current.selectAdminAsset(bubbleSlot, asset("asset-a"));
    view.result.current.selectCandidate(bubbleSlot, "template-candidate");
    a.resolve(new File(["a"], "a.png"));
    await pending;

    expect(runCommand.mock.calls.map(([command]) => command.type)).toEqual(["select-candidate"]);
  });

  it("다른 슬롯의 요청은 서로 무효화하지 않는다", async () => {
    const a = deferred<File>();
    const b = deferred<File>();
    adminAssetToFile.mockReturnValueOnce(a.promise).mockReturnValueOnce(b.promise);
    const { view, runCommand } = setup();

    const first = view.result.current.selectAdminAsset(bubbleSlot, asset("asset-a"));
    const second = view.result.current.selectAdminAsset(pairSlot, asset("asset-b"));
    b.resolve(new File(["b"], "b.png"));
    a.resolve(new File(["a"], "a.png"));
    await Promise.all([first, second]);

    expect(runCommand).toHaveBeenCalledTimes(2);
  });

  it("말풍선 짝 복사의 fetch 중 같은 슬롯의 새 요청이 시작되면 이전 결과를 버리고 알림도 띄우지 않는다", async () => {
    const response = deferred<Response>();
    const fetchMock = vi.fn(() => response.promise);
    vi.stubGlobal("fetch", fetchMock);
    try {
      const { view, runCommand, setNotice, options } = setup();
      options.getDraft = () => ({ uploads: {}, candidateSelections: { [bubbleSlot.id]: "template-asset" } }) as never;
      const copy = view.result.current.copyBubbleToPair(bubbleSlot, pairSlot);
      // 같은 target 슬롯의 더 늦은 요청이 이전 요청을 대체한다.
      options.materialization.uploadRequestTrackerRef.current.begin(pairSlot.id);
      response.resolve(new Response(new Blob(["x"], { type: "image/png" })));
      await copy;

      expect(runCommand).not.toHaveBeenCalled();
      expect(setNotice).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
