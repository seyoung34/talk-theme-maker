import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ regenerate: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/lib/theme/systemTemplates", () => ({ systemTemplateRepository: {
  list: async () => ["a", "b"].map((id, index) => ({ id, bundleId: id, title: id, platform: "android", baseTemplateId: "basic", status: "published", visibility: "public", tags: [], sortOrder: index, updatedAt: index, colors: {}, candidateSelections: {}, uploadRefs: {}, previewMetadata: { colors: {}, refs: {} } })),
  regeneratePreviewMetadata: mocks.regenerate,
} }));
vi.mock("@/lib/theme/systemTemplates/preview", () => ({ createSystemTemplatePreviewUrls: async () => ({}), createSystemTemplatePreviewVisual: () => ({}) }));
vi.mock("@/components/admin/AdminCreateRoleTemplate", () => ({ default: () => null }));
vi.mock("@/components/template/TemplateVisualPreview", () => ({ default: () => null }));
vi.mock("@/components/template/TemplateCard", () => ({ default: ({ title }: { title: string }) => <div>{title}</div> }));
import AdminSystemTemplateList from "./AdminSystemTemplateList";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const unload = () => {
  const event = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
};

describe("system template preview regeneration", () => {
  it("진행률을 보여 주고 이탈을 경고하며 실패분만 다시 시도한다", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    let fail!: (error: Error) => void;
    mocks.regenerate.mockImplementationOnce(() => new Promise((_resolve, reject) => { fail = reject; })).mockResolvedValue(undefined);
    render(<AdminSystemTemplateList />);
    await screen.findByText("a");

    fireEvent.click(screen.getByRole("button", { name: "프리뷰 재생성" }));
    fireEvent.click(screen.getByRole("button", { name: "재생성 시작" }));
    expect(await screen.findByText("프리뷰 재생성 1 / 2 · a (Android)")).toBeTruthy();
    expect(unload()).toBe(true);

    await act(async () => { fail(new Error("upload failed")); });
    expect(await screen.findByText("a (Android): upload failed")).toBeTruthy();
    expect(mocks.regenerate.mock.calls).toEqual([["a"], ["b"]]);
    expect(unload()).toBe(false);

    mocks.regenerate.mockClear();
    fireEvent.click(screen.getByRole("button", { name: "실패분만 다시 시도" }));
    expect(await screen.findByText("프리뷰 메타를 1개 재생성했습니다.")).toBeTruthy();
    expect(mocks.regenerate.mock.calls).toEqual([["a"]]);
    expect(screen.queryByRole("button", { name: "실패분만 다시 시도" })).toBeNull();
  });
});
