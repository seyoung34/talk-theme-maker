import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ regenerate: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/lib/theme/systemTemplates", () => ({ systemTemplateRepository: {
  list: async () => ["a", "a-ios", "b", "c"].map((id, index) => ({ id, bundleId: id[0], title: id[0], platform: id.endsWith("-ios") ? "ios" : "android", baseTemplateId: "basic", status: "published", visibility: "public", tags: [], sortOrder: index, updatedAt: index, colors: {}, candidateSelections: {}, uploadRefs: {}, previewMetadata: { colors: {}, refs: {} } })),
  reorder: async () => {},
  regeneratePreviewMetadata: mocks.regenerate,
} }));
vi.mock("@/lib/theme/systemTemplates/preview", () => ({ createSystemTemplatePreviewUrls: async () => ({}), createSystemTemplatePreviewVisual: () => ({}) }));
vi.mock("@/components/admin/AdminCreateRoleTemplate", () => ({ default: () => null }));
vi.mock("@/components/template/TemplateVisualPreview", () => ({ default: () => null }));
vi.mock("@/components/template/TemplateCard", () => ({ default: ({ title }: { title: string }) => <div>{title}</div> }));
import AdminSystemTemplateList from "./AdminSystemTemplateList";

afterEach(() => { cleanup(); mocks.regenerate.mockReset(); vi.restoreAllMocks(); });

const unload = () => {
  const event = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
};

describe("system template preview regeneration", () => {
  const checkbox = (name: string) => screen.getByRole<HTMLInputElement>("checkbox", { name });
  const button = (name: string) => screen.getByRole<HTMLButtonElement>("button", { name });

  it("상단 버튼으로 선택한 번들의 버전만 즉시 재생성하고 중복 실행을 막는다", async () => {
    let finish!: () => void;
    mocks.regenerate.mockImplementationOnce(() => new Promise<void>((resolve) => { finish = resolve; }));
    render(<AdminSystemTemplateList />);
    await screen.findByText("a");
    expect(screen.getAllByRole("button", { name: /프리뷰 재생성/ })).toEqual([button("전체 프리뷰 재생성")]);
    fireEvent.click(checkbox("a 선택"));
    expect(screen.getAllByRole("button", { name: /프리뷰 재생성/ })).toEqual([button("선택 프리뷰 재생성 (1개)")]);
    fireEvent.click(button("선택 프리뷰 재생성 (1개)"));
    expect(await screen.findByText("프리뷰 재생성 1 / 2 · a (Android)")).toBeTruthy();
    expect(unload()).toBe(true);
    for (const name of ["a 아래로 이동", "b 위로 이동", "순서 저장", "선택 프리뷰 재생성 (1개)"]) {
      expect(button(name).disabled).toBe(true);
      fireEvent.click(button(name));
    }
    await act(async () => finish());
    expect(await screen.findByText("프리뷰 메타를 2개 재생성했습니다.")).toBeTruthy();
    expect(mocks.regenerate.mock.calls).toEqual([["a"], ["a-ios"]]);
    expect(unload()).toBe(false);
  });

  it("이전 실패 중 이번 대상만 교체하고 남은 실패를 함께 재시도한다", async () => {
    mocks.regenerate.mockRejectedValueOnce(new Error("first"))
      .mockRejectedValueOnce(new Error("second"))
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error("third"));
    render(<AdminSystemTemplateList />);
    await screen.findByText("a");
    fireEvent.click(checkbox("b 선택"));
    fireEvent.click(button("선택 프리뷰 재생성 (1개)"));
    await screen.findByText("b (Android): first");
    fireEvent.click(checkbox("b 선택"));
    fireEvent.click(checkbox("c 선택"));
    fireEvent.click(button("선택 프리뷰 재생성 (1개)"));
    await screen.findByText("c (Android): second");
    fireEvent.click(checkbox("c 선택"));
    expect(screen.getByText("b (Android): first")).toBeTruthy();

    fireEvent.click(checkbox("a 선택"));
    fireEvent.click(checkbox("b 선택"));
    fireEvent.click(button("선택 프리뷰 재생성 (2개)"));
    await screen.findByText("a (iOS): third");
    expect(screen.queryByText("b (Android): first")).toBeNull();
    expect(screen.getByText("c (Android): second")).toBeTruthy();
    mocks.regenerate.mockClear();
    fireEvent.click(button("실패분만 다시 시도"));
    await screen.findByText("프리뷰 메타를 2개 재생성했습니다.");
    expect(mocks.regenerate.mock.calls).toEqual([["c"], ["a-ios"]]);
  });

  it("순서를 저장할 때까지 선택·전체·실패 재시도를 막는다", async () => {
    mocks.regenerate.mockRejectedValueOnce(new Error("failed"));
    render(<AdminSystemTemplateList />);
    await screen.findByText("a");
    const original = checkbox("a 선택");
    fireEvent.click(checkbox("b 선택"));
    fireEvent.click(button("선택 프리뷰 재생성 (1개)"));
    await screen.findByText("b (Android): failed");
    expect(checkbox("a 선택")).toBe(original);
    fireEvent.click(checkbox("b 선택"));
    fireEvent.click(button("a 아래로 이동"));
    expect(screen.getByText(/먼저 순서를 저장하세요/)).toBeTruthy();
    expect(button("전체 프리뷰 재생성").disabled).toBe(true);
    fireEvent.click(original);
    const actions = ["선택 프리뷰 재생성 (1개)", "실패분만 다시 시도"];
    for (const name of actions) expect(button(name).disabled).toBe(true);
    fireEvent.click(button("순서 저장"));
    await screen.findByText("템플릿 순서를 저장했습니다.");
    for (const name of actions) expect(button(name).disabled).toBe(false);
  });

  it("전체 선택과 해제 후 선택한 카드만 처리하고 실패한 버전만 재시도한다", async () => {
    mocks.regenerate.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error("failed"));
    render(<AdminSystemTemplateList />);
    await screen.findByText("a");
    const all = checkbox("전체 선택");
    fireEvent.click(all);
    expect(button("선택 프리뷰 재생성 (3개)").disabled).toBe(false);
    fireEvent.click(all);
    expect(button("전체 프리뷰 재생성").disabled).toBe(false);
    fireEvent.click(checkbox("a 선택"));
    fireEvent.click(checkbox("c 선택"));
    expect(all.indeterminate).toBe(true);
    fireEvent.click(button("선택 프리뷰 재생성 (2개)"));
    expect(await screen.findByText("a (iOS): failed")).toBeTruthy();
    expect(mocks.regenerate.mock.calls).toEqual([["a"], ["a-ios"], ["c"]]);
    mocks.regenerate.mockClear();
    fireEvent.click(button("실패분만 다시 시도"));
    expect(await screen.findByText("프리뷰 메타를 1개 재생성했습니다.")).toBeTruthy();
    expect(mocks.regenerate.mock.calls).toEqual([["a-ios"]]);
  });

  it("진행률을 보여 주고 이탈을 경고하며 실패분만 다시 시도한다", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    let fail!: (error: Error) => void;
    mocks.regenerate.mockImplementationOnce(() => new Promise((_resolve, reject) => { fail = reject; })).mockResolvedValue(undefined);
    render(<AdminSystemTemplateList />);
    await screen.findByText("a");

    fireEvent.click(screen.getByRole("button", { name: "전체 프리뷰 재생성" }));
    fireEvent.click(screen.getByRole("button", { name: "재생성 시작" }));
    expect(await screen.findByText("프리뷰 재생성 1 / 4 · a (Android)")).toBeTruthy();
    expect(unload()).toBe(true);

    await act(async () => { fail(new Error("upload failed")); });
    expect(await screen.findByText("a (Android): upload failed")).toBeTruthy();
    expect(mocks.regenerate.mock.calls).toEqual([["a"], ["a-ios"], ["b"], ["c"]]);
    expect(unload()).toBe(false);

    mocks.regenerate.mockClear();
    fireEvent.click(screen.getByRole("button", { name: "실패분만 다시 시도" }));
    expect(await screen.findByText("프리뷰 메타를 1개 재생성했습니다.")).toBeTruthy();
    expect(mocks.regenerate.mock.calls).toEqual([["a"]]);
    expect(screen.queryByRole("button", { name: "실패분만 다시 시도" })).toBeNull();
  });
});
