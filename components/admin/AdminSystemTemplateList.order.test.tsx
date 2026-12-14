import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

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
});
