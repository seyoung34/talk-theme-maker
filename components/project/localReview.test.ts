import { describe, expect, it } from "vitest";
import { buildLocalReviewReport, isLocalReviewEnabled } from "@/components/project/localReview";
import type { EngineApplySummary } from "@/lib/theme/engineResult/applyToEditor";
import { getThemeSlots } from "@/lib/theme/templates";

function emptyAiReport(): EngineApplySummary["report"] {
  const emptyImport = {
    uploads: 0,
    colors: 0,
    appDefault: 0,
    bubbleMaterial: 0,
    missing: [],
    lowContrastOverrides: [],
  };
  return {
    byPlatform: {
      ios: emptyImport,
      android: emptyImport,
    },
    missing: [],
    needsResize: [],
    shared: [],
    conflicts: [],
    mergeConflicts: [],
    shadowedColors: 0, colorNotes: [],
  };
}

describe("isLocalReviewEnabled", () => {
  it("returns false only in production", () => {
    expect(isLocalReviewEnabled("production")).toBe(false);
    expect(isLocalReviewEnabled("development")).toBe(true);
    expect(isLocalReviewEnabled("test")).toBe(true);
    expect(isLocalReviewEnabled(undefined)).toBe(true);
  });
});

describe("buildLocalReviewReport", () => {
  const slots = getThemeSlots("android");

  it("maps contrastWarnings to warn items with 1-decimal ratio and slot metadata", () => {
    const targetSlot = slots.find((slot) => slot.kind === "color")!;
    const report = buildLocalReviewReport({
      platform: "android",
      slots,
      uploads: {},
      colors: {},
      selections: {},
      contrastWarnings: {
        [targetSlot.id]: {
          ratio: 2.14,
          minimumRatio: 4.5,
          background: "#ffffff",
          backgroundLabel: "채팅방 배경",
          message: "채팅방 배경과의 대비가 낮습니다.",
        },
      },
      aiSummary: null,
    });

    const contrastGroup = report.groups.find((group) => group.id === "contrast")!;
    expect(contrastGroup.items).toHaveLength(1);
    expect(contrastGroup.items[0]).toMatchObject({
      severity: "warn",
      title: `대비 낮음 · ${targetSlot.label}`,
      detail: "채팅방 배경과 2.1:1 (최소 4.5:1)",
      slotId: targetSlot.id,
      section: targetSlot.section,
    });
    expect(report.counts).toEqual({ blocker: 0, warn: 1, info: 0 });
  });

  it("counts customized slots per section across uploads, colors, and selections", () => {
    const mainSlot = slots.find((slot) => slot.section === "main")!;
    const tabsSlot = slots.find((slot) => slot.section === "tabs")!;
    const chatSlot = slots.find((slot) => slot.section === "chatroom")!;

    const report = buildLocalReviewReport({
      platform: "android",
      slots,
      uploads: {
        [mainSlot.id]: [{ id: "u1", file: new File(["x"], "bg.png", { type: "image/png" }) }],
      },
      colors: {
        [tabsSlot.id]: "#112233",
      },
      selections: {
        [chatSlot.id]: "cand-1",
      },
      contrastWarnings: {},
      aiSummary: null,
    });

    const mainFill = report.fill.find((row) => row.section === "main")!;
    const tabsFill = report.fill.find((row) => row.section === "tabs")!;
    const chatFill = report.fill.find((row) => row.section === "chatroom")!;
    expect(mainFill.customized).toBeGreaterThanOrEqual(1);
    expect(tabsFill.customized).toBeGreaterThanOrEqual(1);
    expect(chatFill.customized).toBeGreaterThanOrEqual(1);
    expect(report.groups.find((group) => group.id === "ai")!.items).toHaveLength(0);
  });

  it("maps aiSummary entries to blocker, warn, and info in severity order", () => {
    const existingSlot = slots[0]!;
    const aiSummary: EngineApplySummary = {
      name: "테스트 AI 테마",
      report: {
        ...emptyAiReport(),
        missing: [{ platform: "android", slotId: existingSlot.id, role: existingSlot.role, reason: "파일 없음" }],
        conflicts: [
          {
            role: "main_background",
            active: { platform: "android", assetPath: "a.png" },
            other: { platform: "ios", assetPath: "b.png" },
          },
        ],
        needsResize: [
          {
            role: "theme_icon",
            canonical: { platform: "ios", width: 162, height: 162 },
            target: { platform: "android", width: 144, height: 144 },
          },
        ],
      },
      unmapped: [{ slotId: "unknown_slot", bucket: "extra" }],
      bubbleFallback: { issues: ["합성 실패"], canRetry: true },
    };

    const report = buildLocalReviewReport({
      platform: "android",
      slots,
      uploads: {},
      colors: {},
      selections: {},
      contrastWarnings: {},
      aiSummary,
    });

    const aiGroup = report.groups.find((group) => group.id === "ai")!;
    expect(aiGroup.items.map((item) => item.severity)).toEqual([
      "blocker",
      "warn",
      "warn",
      "info",
      "info",
    ]);
    expect(aiGroup.items.find((item) => item.id.startsWith("ai-missing-"))?.slotId).toBe(existingSlot.id);
    expect(report.counts).toEqual({ blocker: 1, warn: 2, info: 2 });
  });
});

describe("buildLocalReviewReport - 대비 등급", () => {
  it("참고 등급의 대비 안내는 info로 센다", () => {
    const report = buildLocalReviewReport({
      platform: "android",
      slots: [],
      uploads: {},
      colors: {},
      selections: {},
      contrastWarnings: {
        background: { ratio: 1.1, minimumRatio: 3, background: "#191919", backgroundLabel: "Android 선택 칩 배경", message: "참고", severity: "info" },
      },
      aiSummary: null,
    });

    expect(report.counts).toEqual({ blocker: 0, warn: 0, info: 1 });
  });
});
