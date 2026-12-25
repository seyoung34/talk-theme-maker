// @vitest-environment happy-dom
import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { removeDeniedSelections, useCatalogSelectionValidation } from "@/components/project/hooks/useCatalogSelectionValidation";
import { createEmptyThemeDraft, type ThemeDraft } from "@/lib/theme/project/draft";
import type { SlotUploadEntry, SlotUploads } from "@/lib/theme/project/state";

const catalogEntry = (id: string, assetId: string): SlotUploadEntry => ({
  id,
  catalog: {
    selection: { kind: "catalog", assetId, revision: 1, variantKey: "canonical" },
    fileName: `${assetId}.png`,
    mimeType: "image/png",
    size: 10,
    sourceScale: 3,
    width: 10,
    height: 10,
    pngSignatureVerified: true,
  },
});
const fileEntry = (id: string): SlotUploadEntry => ({ id, file: new File(["x"], `${id}.png`, { type: "image/png" }) });

let fetchMock: ReturnType<typeof vi.fn>;
const respond = (denied: { slotId: string; assetId: string }[]) => fetchMock.mockResolvedValue({ ok: true, json: async () => ({ denied }) });

beforeEach(() => {
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  respond([]);
});
afterEach(() => vi.unstubAllGlobals());

const baseOptions = (uploads: SlotUploads, overrides: Partial<Parameters<typeof useCatalogSelectionValidation>[0]> = {}) => ({
  enabled: true,
  platform: "android" as const,
  uploads,
  getDraft: () => ({ ...createEmptyThemeDraft(), uploads }),
  apply: vi.fn(),
  onDenied: vi.fn(),
  ...overrides,
});

describe("useCatalogSelectionValidation", () => {
  it("catalog 선택이 없으면 요청하지 않고, 무관한 업로드를 추가해도 다시 요청하지 않는다", async () => {
    const base: SlotUploads = { s1: [catalogEntry("e1", "a")] };
    const { rerender } = renderHook((props) => useCatalogSelectionValidation(props), { initialProps: baseOptions(base) });
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));

    rerender(baseOptions({ ...base, s3: [fileEntry("f1")] }));
    rerender(baseOptions({ s1: [catalogEntry("e1", "a"), fileEntry("f2")], s3: [fileEntry("f1")] }));
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const none = renderHook(() => useCatalogSelectionValidation(baseOptions({ s1: [fileEntry("f")] })));
    none.unmount();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("편집 중 선택·플랫폼 변경은 요청하지 않고 명시적 재검증은 최신 선택을 쓴다", async () => {
    const { result, rerender } = renderHook((props) => useCatalogSelectionValidation(props), { initialProps: baseOptions({ s1: [catalogEntry("e1", "a")] }) });
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    rerender(baseOptions({ s1: [catalogEntry("e2", "b")] }, { platform: "ios" }));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await result.current();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({ platform: "ios", items: [{ slotId: "s1", assetId: "b" }] });
  });

  it("부트스트랩 완료 전에는 검증하지 않고 완료 시 한 번 검증한다", async () => {
    const uploads = { s1: [catalogEntry("e1", "a")] };
    const { rerender } = renderHook((props) => useCatalogSelectionValidation(props), { initialProps: baseOptions(uploads, { enabled: false }) });
    expect(fetchMock).not.toHaveBeenCalled();
    rerender(baseOptions(uploads));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
  });

  it("enabled가 꺼져 있으면 요청하지 않는다", () => {
    renderHook(() => useCatalogSelectionValidation(baseOptions({ s1: [catalogEntry("e1", "a")] }, { enabled: false })));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("응답은 요청 시점이 아니라 응답 시점의 최신 초안 기준으로 적용한다", async () => {
    respond([{ slotId: "s1", assetId: "a" }]);
    const requested: SlotUploads = { s1: [catalogEntry("e1", "a")] };
    const latestDraft: ThemeDraft = { ...createEmptyThemeDraft(), uploads: { s1: [catalogEntry("e1", "a"), fileEntry("later")] } };
    const options = baseOptions(requested, { getDraft: () => latestDraft });
    renderHook(() => useCatalogSelectionValidation(options));
    await waitFor(() => expect(options.apply).toHaveBeenCalledTimes(1));
    expect(options.apply).toHaveBeenCalledWith([{ slotId: "s1", assetId: "a" }], latestDraft);
    expect(options.onDenied).toHaveBeenCalledTimes(1);
  });

  it("이전 플랫폼에서 늦게 온 거부 응답으로 현재 선택을 지우지 않는다", async () => {
    let resolve!: (value: unknown) => void;
    fetchMock.mockReturnValue(new Promise((done) => { resolve = done; }));
    const uploads = { s1: [catalogEntry("e1", "a")] };
    const apply = vi.fn();
    const { rerender } = renderHook((props) => useCatalogSelectionValidation(props), { initialProps: baseOptions(uploads, { apply }) });
    rerender(baseOptions(uploads, { platform: "ios", apply }));
    resolve({ ok: true, json: async () => ({ denied: [{ slotId: "s1", assetId: "a" }] }) });
    await Promise.resolve();
    await Promise.resolve();
    expect(apply).not.toHaveBeenCalled();
  });

  it("거부가 없으면 apply를 부르지 않는다", async () => {
    const options = baseOptions({ s1: [catalogEntry("e1", "a")] });
    renderHook(() => useCatalogSelectionValidation(options));
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    await Promise.resolve();
    expect(options.apply).not.toHaveBeenCalled();
  });
});

describe("removeDeniedSelections", () => {
  it("거부된 업로드·원격 ref·그 업로드를 가리키던 후보 선택만 걷어낸다", () => {
    const draft: ThemeDraft = {
      ...createEmptyThemeDraft(),
      uploads: { s1: [catalogEntry("e1", "a"), catalogEntry("e2", "b")], s2: [fileEntry("f")] },
      remoteUploadRefs: { s1: [{ id: "r1", fileName: "a.png", mimeType: "image/png", size: 1, catalog: { kind: "catalog", assetId: "a", revision: 1, variantKey: "canonical" } }] },
      candidateSelections: { s1: "e1", s2: "f", s3: "e1" },
    };
    const next = removeDeniedSelections(draft, [{ slotId: "s1", assetId: "a" }]);
    expect(next.uploads.s1?.map((entry) => entry.id)).toEqual(["e2"]);
    expect(next.uploads.s2).toEqual(draft.uploads.s2);
    expect(next.remoteUploadRefs.s1).toEqual([]);
    expect(next.candidateSelections).toEqual({ s2: "f", s3: "e1" });
  });
});
