// @vitest-environment happy-dom
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { exportColorAnalysisTimeoutMs, useProjectExport } from "@/components/project/hooks/useProjectExport";
import { ExportPayloadTooLargeError } from "@/lib/theme/export/payloadUsage";
import { createEmptyThemeDraft } from "@/lib/theme/project/draft";
import { getInitialSlotCandidateSelections } from "@/lib/theme/project/state";
import { getThemeSlots, getThemeTemplate } from "@/lib/theme/templates";
import * as colorPalette from "@/lib/theme/colorPalette";
import { resolveEditorColors } from "@/components/project/autoColorRecommendations";
import { emptyPreviewRecord, withEditorColors } from "@/components/template/userTemplateVisual";
import { mergeSlotUploads } from "@/components/project/projectImporterHelpers";

/**
 * 용량 초과 오류의 표시 방식.
 *
 * 알림은 내보내기 대화상자의 배경 막 뒤에 깔려 흐리고 누를 수 없고, 기본은 2.5초 뒤 사라진다. 그래서 용량 초과로
 * 판정한 모든 경로는 알림을 남기고 대화상자를 닫아야 한다. 상세가 없는 413(`content-length` 초과, 프록시가 만든
 * 413)도 마찬가지다 — 이 파일은 그 경로들이 같은 방식으로 표시되는지를 고정한다.
 */
const { createExportFormData, trackAnalyticsEvent } = vi.hoisted(() => ({
  createExportFormData: vi.fn(async () => new FormData()),
  trackAnalyticsEvent: vi.fn(),
}));

vi.mock("@/components/project/exportClient", async () => {
  const actual = await vi.importActual<typeof import("@/components/project/exportClient")>("@/components/project/exportClient");
  return { ...actual, createExportFormData };
});
vi.mock("@/lib/analytics/ga4", () => ({ trackAnalyticsEvent }));
vi.mock("@/lib/billing/signupBonusClient", () => ({ claimSignupBonusFromClient: vi.fn(async () => null) }));

const platform = "android" as const;
const template = getThemeTemplate("basic");
const slots = getThemeSlots(platform);

function renderExport(aiProvenance?: { appliedRevision: number }, onCatalogAccessDenied?: () => Promise<void>) {
  const setNotice = vi.fn();
  const draft = { ...createEmptyThemeDraft(), candidateSelections: getInitialSlotCandidateSelections(slots, "basic", template) };
  const view = renderHook(() =>
    useProjectExport({
      aiProvenance,
      onCatalogAccessDenied,
      activeTemplate: template,
      getDraft: () => draft,
      displayTemplateName: "기본 템플릿",
      ensureSystemTemplateUploadsHydrated: async () => ({}),
      platform,
      setNotice,
      slots,
      templateId: "basic",
    }),
  );
  return { ...view, setNotice };
}

async function submitWithOpenDialog(view: ReturnType<typeof renderExport>) {
  act(() => view.result.current.setExportDialogOpen(true));
  expect(view.result.current.exportDialogOpen).toBe(true);
  await act(async () => {
    await view.result.current.submitExport();
  });
}

function mockExportResponse(status: number, body: unknown) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes("/api/export/android")) {
      return new Response(typeof body === "string" ? body : JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
    }
    return new Response(JSON.stringify({ user: null, credits: 0, isAdmin: false }), { status: 200, headers: { "content-type": "application/json" } });
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

beforeEach(() => {
  createExportFormData.mockClear();
  createExportFormData.mockImplementation(async () => new FormData());
  trackAnalyticsEvent.mockClear();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("useProjectExport - 용량 초과 표시", () => {
  it.each(["catalog_asset_not_allowed", "catalog_asset_not_found"])("서버의 %s 오류 시 선택을 재검증하고 편집기를 안내한다", async (reason) => {
    mockExportResponse(reason === "catalog_asset_not_allowed" ? 403 : 409, { error: "이미지를 다시 선택해 주세요.", reason });
    const revalidate = vi.fn(async () => {});
    const view = renderExport(undefined, revalidate);
    await submitWithOpenDialog(view);
    expect(revalidate).toHaveBeenCalledTimes(1);
    expect(view.result.current.exportDialogOpen).toBe(false);
    expect(view.setNotice).toHaveBeenLastCalledWith(expect.objectContaining({ tone: "error", message: "이미지를 다시 선택해 주세요." }));
  });

  it("reports AI provenance immediately after export start even when payload validation fails", async () => {
    createExportFormData.mockRejectedValue(new ExportPayloadTooLargeError("too large"));
    mockExportResponse(200, {});
    const view = renderExport({ appliedRevision: 3 });
    await submitWithOpenDialog(view);
    const calls = trackAnalyticsEvent.mock.calls;
    const index = calls.findIndex(([name]) => name === "export_started");
    expect(index).toBeGreaterThanOrEqual(0);
    expect(calls[index + 1]).toEqual(["ai_export_started", { platform: "android", export_mode: "apk", applied_revision: 3 }]);
    expect(calls.filter(([name]) => name === "ai_export_started")).toHaveLength(1);
  });
  it("내보내기 요청은 getDraft의 최신 색·선택·말풍선 값으로 만든다", async () => {
    createExportFormData.mockRejectedValue(new ExportPayloadTooLargeError("too large"));
    mockExportResponse(200, {});
    const draft = {
      ...createEmptyThemeDraft(),
      colors: { "android-main-title": "#FF010203" },
      candidateSelections: { "android-main-title": "android-main-title:base" },
      bubbleGeometry: { "android-bubble-me-1": { stretch: { x: 1, y: 2 }, contentInsets: { top: 1, right: 1, bottom: 1, left: 1 } } },
      bubbleMarkers: { "android-bubble-me-1": { left: 1 } },
      bubbleInsets: { "android-bubble-me-1": { top: 1 } },
      bubbleStretch: { "android-bubble-me-1": { x: 1 } },
      bubbleFlipX: { "android-bubble-me-1": true },
    };
    const view = renderHook(() =>
      useProjectExport({
        activeTemplate: template, getDraft: () => draft as never, displayTemplateName: "기본 템플릿",
        ensureSystemTemplateUploadsHydrated: async () => ({}), platform, setNotice: vi.fn(), slots, templateId: "basic",
      }),
    );
    act(() => view.result.current.setExportDialogOpen(true));
    await act(async () => { await view.result.current.submitExport(); });
    expect(createExportFormData).toHaveBeenCalledWith(expect.objectContaining({
      colors: draft.colors, selections: draft.candidateSelections, bubbleGeometry: draft.bubbleGeometry,
      bubbleMarkers: draft.bubbleMarkers, bubbleInsets: draft.bubbleInsets, bubbleStretch: draft.bubbleStretch, bubbleFlipX: draft.bubbleFlipX,
    }));
  });
  it.each(["android", "ios"] as const)("waits for current image analysis and exports the same colors as the thumbnail (%s)", async (currentPlatform) => {
    const currentSlots = getThemeSlots(currentPlatform);
    const image = currentSlots.find(slot => slot.role === "main_background")!;
    const selections = getInitialSlotCandidateSelections(currentSlots, "basic", template);
    const palette = (color: string) => ({ representative: color, average: color, top: color, bottom: color, accent: color });
    let finishOld!: (value: ReturnType<typeof palette>) => void;
    const oldResult = new Promise<ReturnType<typeof palette>>(resolve => { finishOld = resolve; });
    const extract = vi.spyOn(colorPalette, "extractThemeImagePalette").mockImplementation(async source => source.file?.name === "old.png" ? oldResult : palette("#F0E0D0"));
    const makeDraft = (name: string) => ({ ...createEmptyThemeDraft(), uploads: { [image.id]: [{ id: "upload", file: new File([name], name) }] }, candidateSelections: { ...selections, [image.id]: "upload" } });
    let draft = makeDraft("old.png");
    createExportFormData.mockRejectedValue(new ExportPayloadTooLargeError("stop"));
    mockExportResponse(200, {});
    const view = renderHook(() => useProjectExport({ activeTemplate: template, getDraft: () => draft, displayTemplateName: "기본", ensureSystemTemplateUploadsHydrated: async () => draft.uploads, platform: currentPlatform, setNotice: vi.fn(), slots: currentSlots, templateId: "basic" }));
    let submission!: Promise<void>;
    act(() => { submission = view.result.current.submitExport(); });
    await vi.waitFor(() => expect(extract).toHaveBeenCalled());
    expect(createExportFormData).not.toHaveBeenCalled();
    draft = makeDraft("new.png");
    await act(async () => { finishOld(palette("#101010")); await submission; });
    const expected = await resolveEditorColors({ platform: currentPlatform, templateId: "basic", ...draft, isFreshResult: true });
    const thumbnail = await withEditorColors({ ...emptyPreviewRecord(currentPlatform), ...draft, isFreshResult: true });
    expect(createExportFormData).toHaveBeenCalledWith(expect.objectContaining({ colors: expected.colors, uploads: draft.uploads }));
    expect(thumbnail.colors).toEqual(expected.colors);
  });
  it("exports a catalog upload without a preview when hydration only recreates equivalent objects", async () => {
    const image = slots.find(slot => slot.role === "main_background")!;
    const catalog = { selection: { kind: "catalog" as const, assetId: "admin:a", revision: 1, variantKey: "canonical" }, fileName: "bg.png", mimeType: "image/png", size: 10, sourceScale: 3 as const, width: 9, height: 9, pngSignatureVerified: true as const };
    const entry = { id: "u1", catalog };
    let draft = { ...createEmptyThemeDraft(), uploads: { [image.id]: [entry] }, remoteUploadRefs: { [image.id]: [{ id: "u1", fileName: "bg.png", mimeType: "image/png", size: 10 }] }, candidateSelections: { ...getInitialSlotCandidateSelections(slots, "basic", template), [image.id]: "u1" } };
    const hydrate = vi.fn(async () => {
      const uploads = mergeSlotUploads(draft.uploads, { [image.id]: [{ ...entry, catalog: { ...catalog } }] });
      draft = { ...draft, uploads: uploads as typeof draft.uploads };
      return uploads;
    });
    createExportFormData.mockRejectedValue(new ExportPayloadTooLargeError("stop"));
    mockExportResponse(200, {});
    const view = renderHook(() => useProjectExport({ activeTemplate: template, getDraft: () => draft, displayTemplateName: "기본", ensureSystemTemplateUploadsHydrated: hydrate, platform, setNotice: vi.fn(), slots, templateId: "basic" }));
    await act(async () => { await view.result.current.submitExport(); });
    expect(hydrate).toHaveBeenCalledTimes(1);
    expect(createExportFormData).toHaveBeenCalledWith(expect.objectContaining({ uploads: draft.uploads }));
  });
  it("retries when a file changes during hydration even if its metadata is identical", async () => {
    const image = slots.find(slot => slot.role === "main_background")!;
    const makeFile = (data: string) => new File([data], "bg.png", { lastModified: 1 });
    let draft = { ...createEmptyThemeDraft(), uploads: { [image.id]: [{ id: "u1", file: makeFile("a") }] }, candidateSelections: { [image.id]: "u1" } };
    const replacement = makeFile("b");
    const hydrate = vi.fn(async () => {
      if (draft.uploads[image.id][0].file !== replacement) draft = { ...draft, uploads: { [image.id]: [{ id: "u1", file: replacement }] } };
      return draft.uploads;
    });
    createExportFormData.mockRejectedValue(new ExportPayloadTooLargeError("stop"));
    mockExportResponse(200, {});
    const view = renderHook(() => useProjectExport({ activeTemplate: template, getDraft: () => draft, displayTemplateName: "기본", ensureSystemTemplateUploadsHydrated: hydrate, platform, setNotice: vi.fn(), slots, templateId: "basic" }));
    await act(async () => { await view.result.current.submitExport(); });
    expect(hydrate).toHaveBeenCalledTimes(2);
    expect(createExportFormData).toHaveBeenCalledWith(expect.objectContaining({ uploads: draft.uploads }));
  });
  it.each(["android", "ios"] as const)("keeps stored auto colors when image analysis fails (%s)", async (currentPlatform) => {
    const currentSlots = getThemeSlots(currentPlatform);
    const image = currentSlots.find(slot => slot.role === "main_background")!;
    const title = currentSlots.find(slot => slot.role === "main_title_color")!;
    const colors = { [title.id]: "#123456" };
    const catalog = { selection: { kind: "catalog" as const, assetId: "admin:a", revision: 1, variantKey: "canonical" }, fileName: "bg.png", mimeType: "image/png", size: 10, sourceScale: 3 as const, width: 9, height: 9, pngSignatureVerified: true as const, previewUrl: "https://assets.test/expired.png" };
    const draft = { ...createEmptyThemeDraft(), colors, uploads: { [image.id]: [{ id: "u1", catalog }] }, candidateSelections: { ...getInitialSlotCandidateSelections(currentSlots, "basic", template), [image.id]: "u1" } };
    vi.spyOn(console, "warn").mockImplementation(() => {});
    createExportFormData.mockRejectedValue(new ExportPayloadTooLargeError("stop"));
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => String(input).startsWith("https://assets.test/") ? new Response(null, { status: 403 }) : Response.json({ user: null, credits: 0, isAdmin: false }));
    vi.stubGlobal("fetch", fetchMock);
    const view = renderHook(() => useProjectExport({ activeTemplate: template, getDraft: () => draft, displayTemplateName: "기본", ensureSystemTemplateUploadsHydrated: async () => draft.uploads, platform: currentPlatform, setNotice: vi.fn(), slots: currentSlots, templateId: "basic" }));
    await act(async () => { await view.result.current.submitExport(); });
    expect(fetchMock.mock.calls.some(([url]) => String(url).startsWith("https://assets.test/"))).toBe(true);
    expect(createExportFormData).toHaveBeenCalledWith(expect.objectContaining({ colors }));
  });
  it("falls back to stored colors after a stalled image decode", async () => {
    vi.useFakeTimers();
    try {
      const image = slots.find(slot => slot.role === "main_background")!;
      const title = slots.find(slot => slot.role === "main_title_color")!;
      const colors = { [title.id]: "#123456" };
      const draft = { ...createEmptyThemeDraft(), colors, uploads: { [image.id]: [{ id: "u1", file: new File(["stalled"], "bg.png") }] }, candidateSelections: { ...getInitialSlotCandidateSelections(slots, "basic", template), [image.id]: "u1" } };
      const extract = vi.spyOn(colorPalette, "extractThemeImagePalette").mockImplementation(() => new Promise(() => {}));
      createExportFormData.mockRejectedValue(new ExportPayloadTooLargeError("stop"));
      mockExportResponse(200, {});
      const view = renderHook(() => useProjectExport({ activeTemplate: template, getDraft: () => draft, displayTemplateName: "기본", ensureSystemTemplateUploadsHydrated: async () => draft.uploads, platform, setNotice: vi.fn(), slots, templateId: "basic" }));
      let submission!: Promise<void>;
      await act(async () => { submission = view.result.current.submitExport(); await Promise.resolve(); });
      expect(extract).toHaveBeenCalled();
      expect(createExportFormData).not.toHaveBeenCalled();
      await act(async () => { await vi.advanceTimersByTimeAsync(exportColorAnalysisTimeoutMs); await submission; });
      expect(createExportFormData).toHaveBeenCalledWith(expect.objectContaining({ colors }));
    } finally { vi.useRealTimers(); }
  });
  it("does not report AI export without provenance", async () => {
    createExportFormData.mockRejectedValue(new ExportPayloadTooLargeError("too large"));
    mockExportResponse(200, {});
    await submitWithOpenDialog(renderExport());
    expect(trackAnalyticsEvent.mock.calls.some(([name]) => name === "ai_export_started")).toBe(false);
  });
  const persistentError = expect.objectContaining({ tone: "error", persistent: true });

  it("업로드 전 사전 검사가 막으면 알림을 남기고 대화상자를 닫으며 서버로 보내지 않는다", async () => {
    createExportFormData.mockImplementation(async () => {
      throw new ExportPayloadTooLargeError("이미지 용량이 너무 커서 내보낼 수 없어요.");
    });
    const fetchMock = mockExportResponse(200, {});
    const view = renderExport();

    await submitWithOpenDialog(view);

    expect(view.setNotice).toHaveBeenLastCalledWith(persistentError);
    expect(view.result.current.exportDialogOpen).toBe(false);
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes("/api/export/android"))).toBe(false);
    expect(trackAnalyticsEvent).toHaveBeenCalledWith("export_failed", expect.objectContaining({ failure_reason: "payload_too_large" }));
  });

  it("서버 413이 상세를 담으면 슬롯 이름과 비율 문구를 남기고 대화상자를 닫는다", async () => {
    const mainBackground = slots.find((slot) => slot.id === "android-main-background")!;
    mockExportResponse(413, {
      error: "서버 문구",
      reason: "export_payload_too_large",
      details: { totalBytes: 60, maxBytes: 50, entries: [{ path: mainBackground.path, bytes: 30 }] },
    });
    const view = renderExport();

    await submitWithOpenDialog(view);

    expect(view.setNotice).toHaveBeenLastCalledWith(
      expect.objectContaining({ tone: "error", persistent: true, message: expect.stringContaining(`• ${mainBackground.label} · 전체의 50%`) }),
    );
    expect(view.result.current.exportDialogOpen).toBe(false);
  });

  it("상세 없는 413(content-length 초과)도 같은 방식으로 표시한다", async () => {
    mockExportResponse(413, { error: "서버 문구", reason: "payload_too_large", maxBytes: 50 * 1024 * 1024 });
    const view = renderExport();

    await submitWithOpenDialog(view);

    expect(view.setNotice).toHaveBeenLastCalledWith(expect.objectContaining({ tone: "error", persistent: true, message: "서버 문구" }));
    expect(view.result.current.exportDialogOpen).toBe(false);
    expect(trackAnalyticsEvent).toHaveBeenCalledWith("export_failed", expect.objectContaining({ failure_reason: "payload_too_large" }));
  });

  it("JSON이 아닌 413(프록시가 만든 응답)도 일반 안내로 같은 방식으로 표시한다", async () => {
    mockExportResponse(413, "<html>Request Entity Too Large</html>");
    const view = renderExport();

    await submitWithOpenDialog(view);

    expect(view.setNotice).toHaveBeenLastCalledWith(expect.objectContaining({ tone: "error", persistent: true, message: expect.stringContaining("이미지 용량이 너무 커서") }));
    expect(view.result.current.exportDialogOpen).toBe(false);
  });

  it("용량 초과가 아닌 서버 오류는 기존대로 남기지 않고 대화상자도 닫지 않는다", async () => {
    mockExportResponse(500, { error: "내보내기에 실패했습니다.", reason: "android_export_failed" });
    const view = renderExport();

    await submitWithOpenDialog(view);

    const notice = view.setNotice.mock.calls.at(-1)?.[0] as { persistent?: boolean; message: string };
    expect(notice.message).toBe("내보내기에 실패했습니다.");
    expect(notice.persistent).toBeUndefined();
    expect(view.result.current.exportDialogOpen).toBe(true);
  });
});

it("uses a saving-only insufficient-credit notice for the native UA", async () => {
  vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Android TalkThemeAndroid/1");
  mockExportResponse(402, { reason: "insufficient_credits" });
  const view = renderExport();
  await submitWithOpenDialog(view);
  const notices = view.setNotice.mock.calls.map(([notice]) => notice);
  // 진행은 내보내기 창이 보여 주므로 시작 알림은 띄우지 않는다. 지난 알림만 걷는다.
  expect(notices[0]).toBeNull();
  expect(notices).toContainEqual(expect.objectContaining({ tone: "error", message: expect.stringContaining("크레딧이 부족해") }));
  for (const notice of notices.filter(Boolean)) expect(notice.message).not.toMatch(/APK|다운로드|충전/);
});
