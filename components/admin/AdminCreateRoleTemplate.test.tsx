import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AdminCreateRoleTemplate from "@/components/admin/AdminCreateRoleTemplate";

const push = vi.fn();
const rpc = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({ rpc }) }));

const open = async () => {
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "새 시스템 템플릿" })); });
};

describe("AdminCreateRoleTemplate", () => {
  beforeEach(() => { push.mockReset(); rpc.mockReset(); localStorage.clear(); });
  afterEach(() => cleanup());

  it("creates both variants in one RPC and opens /admin/edit", async () => {
    rpc.mockResolvedValue({ data: { bundle_id: "b-1", android_variant_id: "a-1", ios_variant_id: "i-1" }, error: null });
    render(<AdminCreateRoleTemplate />);
    await open();
    fireEvent.change(screen.getByLabelText("템플릿 이름"), { target: { value: "  새 이름  " } });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "만들고 편집하기" })); });
    await waitFor(() => expect(push).toHaveBeenCalledWith("/admin/edit"));
    expect(JSON.parse(localStorage.getItem("kakaotalk-theme-maker:template-start:v1")!)).toMatchObject({
      templateId: "basic",
      platform: "android",
      systemTemplateId: "a-1",
      systemTemplateBundleId: "b-1",
      editMode: "admin",
    });
    expect(rpc).toHaveBeenCalledWith("create_system_role_template", { p_title: "새 이름", p_description: null, p_tags: [] });
  });

  it("rejects an invalid name before calling the server", async () => {
    render(<AdminCreateRoleTemplate />);
    await open();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "만들고 편집하기" })); });
    expect(screen.getByRole("alert").textContent).toContain("이름");
    expect(rpc).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
  });

  it("shows server errors without navigating", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "42501", message: "forbidden" } });
    render(<AdminCreateRoleTemplate />);
    await open();
    fireEvent.change(screen.getByLabelText("템플릿 이름"), { target: { value: "이름" } });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "만들고 편집하기" })); });
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("관리자 권한"));
    expect(push).not.toHaveBeenCalled();
  });
});
