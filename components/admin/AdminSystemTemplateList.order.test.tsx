import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ reorder: vi.fn().mockResolvedValue(undefined) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/lib/theme/systemTemplates", () => ({ systemTemplateRepository: {
  list: async () => ["default", "a", "b"].map((id, index) => ({ id, bundleId: id, title: id, platform: "android", baseTemplateId: "basic", status: "published", visibility: "public", tags: id === "default" ? ["default"] : [], sortOrder: index, updatedAt: index, colors: {}, candidateSelections: {}, uploadRefs: {}, previewMetadata: { colors: {}, refs: {} } })),
  reorder: mocks.reorder,
} }));
vi.mock("@/lib/theme/systemTemplates/preview", () => ({ createSystemTemplatePreviewUrls: async () => ({}), createSystemTemplatePreviewVisual: () => ({}) }));
vi.mock("@/components/admin/AdminCreateRoleTemplate", () => ({ default: () => null }));
vi.mock("@/components/template/TemplateVisualPreview", () => ({ default: () => null }));
vi.mock("@/components/template/TemplateCard", () => ({ default: ({ title }: { title: string }) => <div>{title}</div> }));
import AdminSystemTemplateList from "./AdminSystemTemplateList";

afterEach(() => { cleanup(); vi.clearAllMocks(); });
beforeEach(() => { mocks.reorder.mockReset().mockResolvedValue(undefined); });
describe("system template ordering", () => {
  it("pins default and saves the reordered unified list", async () => {
    render(<AdminSystemTemplateList />);
    expect(await screen.findByText("기본 템플릿 · 최상단 고정")).toBeTruthy();
    expect((screen.getByRole("button", { name: "default 아래로 이동" }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "a 위로 이동" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "b 위로 이동" }));
    fireEvent.click(screen.getByRole("button", { name: "순서 저장" }));
    await waitFor(() => expect(mocks.reorder).toHaveBeenCalledWith(["default", "b", "a"]));
  });
  it("disables order controls while saving and permits retry after failure", async () => {
    let reject!: (error: Error) => void;
    mocks.reorder.mockImplementationOnce(() => new Promise((_resolve, fail) => { reject = fail; }));
    const errorLog = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      render(<AdminSystemTemplateList />);
      fireEvent.click(await screen.findByRole("button", { name: "b 위로 이동" }));
      const save = screen.getByRole("button", { name: "순서 저장" }) as HTMLButtonElement;
      fireEvent.click(save);
      expect(save.disabled).toBe(true);
      expect((screen.getByRole("button", { name: "b 아래로 이동" }) as HTMLButtonElement).disabled).toBe(true);
      fireEvent.click(save);
      expect(mocks.reorder).toHaveBeenCalledTimes(1);
      await act(async () => { reject(new Error("failed")); });
      expect(await screen.findByText("순서를 저장하지 못했습니다. 목록을 새로고침한 뒤 다시 시도해 주세요.")).toBeTruthy();
      expect(save.disabled).toBe(false);
      fireEvent.click(save);
      await waitFor(() => expect(mocks.reorder).toHaveBeenCalledTimes(2));
    } finally { errorLog.mockRestore(); }
  });
});
