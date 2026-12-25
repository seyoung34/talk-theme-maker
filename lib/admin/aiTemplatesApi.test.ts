import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("@/lib/notices/adminApi", () => ({ denyNonAdmin: vi.fn() }));
vi.mock("@/lib/supabase/auth", () => ({ getCurrentAdmin: vi.fn().mockResolvedValue({ user: { id: "actor" } }) }));
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: vi.fn() }));
import { denyNonAdmin } from "@/lib/notices/adminApi";
import { createAdminClient } from "@/lib/supabase/server";
import { adminTemplates, listTemplates } from "./aiTemplatesApi";
describe("admin AI template API", () => {
  beforeEach(() => vi.clearAllMocks());
  it("denies unauthenticated writes before database access", async () => {
    vi.mocked(denyNonAdmin).mockResolvedValue(new Response(null, { status: 401 }) as never);
    expect((await adminTemplates(new Request("http://localhost", { method: "POST" }))).status).toBe(401);
    expect(createAdminClient).not.toHaveBeenCalled();
  });
  it("returns Korean validation failures", async () => {
    vi.mocked(denyNonAdmin).mockResolvedValue(null);
    vi.mocked(createAdminClient).mockReturnValue({} as never);
    const response = await adminTemplates(new Request("http://localhost", { method: "POST", body: "{}" }));
    expect(response.status).toBe(400);
    expect((await response.json()).error).toContain("슬러그");
  });
  it("filters and orders public results, dropping a malformed style only", async () => {
    const query = { select: vi.fn().mockReturnThis(), order: vi.fn().mockReturnThis(), eq: vi.fn().mockResolvedValue({ data: [{ slug: "sample", title: "title", prompt_ko: "prompt", subject_highlight: "", style_template_id: "../bad", style_version: 7, thumbnail_path: "/images/ai-templates/paper.webp", sort_order: 1, created_by: "secret" }], error: null }) };
    const from = vi.fn().mockReturnValue(query);
    vi.mocked(createAdminClient).mockReturnValue({ from } as never);
    const rows = await listTemplates(true);
    expect(from.mock.calls).toEqual([["ai_prompt_templates"]]);
    expect(query.select.mock.calls[0][0]).not.toMatch(/style_version|\*/);
    expect(JSON.stringify(rows)).not.toMatch(/style_?version/i);
    expect(query.eq).toHaveBeenCalledWith("is_public", true);
    expect(query.order.mock.calls).toEqual([["sort_order"], ["created_at"]]);
    expect(rows[0]).toMatchObject({ slug: "sample", styleTemplateId: undefined });
    expect(rows[0]).not.toHaveProperty("created_by");
  });
  it("adds the published and latest version numbers for admins, without wording", async () => {
    const cards = { select: vi.fn().mockReturnThis(), order: vi.fn().mockReturnThis(), then: (done: (value: unknown) => unknown) => Promise.resolve({ data: [{ slug: "a", style_template_id: "fake-style", style_version: 1, thumbnail_path: null }, { slug: "b", style_template_id: null, style_version: null, thumbnail_path: null }], error: null }).then(done) };
    const versions = { select: vi.fn().mockReturnThis(), order: vi.fn().mockResolvedValue({ data: [{ style_id: "fake-style", version: 3 }, { style_id: "fake-style", version: 1 }], error: null }) };
    vi.mocked(createAdminClient).mockReturnValue({ from: (table: string) => table === "ai_style_versions" ? versions : cards } as never);
    expect(await listTemplates()).toMatchObject([{ style_version: 1, latestStyleVersion: 3 }, { style_version: null, latestStyleVersion: null }]);
    expect(versions.select).toHaveBeenCalledWith("style_id,version");
  });
  it.each([
    [{ code: "23505", message: 'duplicate key value violates unique constraint "ai_prompt_templates_public_style_idx"' }, 400, "이 그림체를 쓰는 공개 카드가 이미 있습니다."],
    [{ code: "23505", message: 'duplicate key value violates unique constraint "ai_prompt_templates_slug_key"' }, 400, "이미 사용 중인 슬러그입니다."],
    [{ code: "23503", message: "foreign key" }, 400, "저장되지 않은 그림체 버전입니다."],
    [{ code: "XX000", message: "secret" }, 500, "저장하지 못했습니다."],
  ])("publishes a version through PATCH and explains database rejection %j", async (error, status, message) => {
    vi.mocked(denyNonAdmin).mockResolvedValue(null);
    const previous = { id: "id", slug: "sample", title: "제목", prompt_ko: "고양이", subject_highlight: "", style_template_id: "fake-style", style_version: 1, thumbnail_path: "/images/ai-templates/paper.webp", is_public: true, sort_order: 0 };
    const chain: Record<string, unknown> = { maybeSingle: async () => ({ data: previous, error: null }), single: async () => ({ data: null, error }) };
    for (const name of ["select", "eq", "update"]) chain[name] = vi.fn(() => chain);
    vi.mocked(createAdminClient).mockReturnValue({ from: () => chain } as never);
    const response = await adminTemplates(new Request("http://localhost", { method: "PATCH", body: JSON.stringify({ styleVersion: 2 }) }), "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa");
    expect(chain.update).toHaveBeenCalledWith(expect.objectContaining({ style_version: 2, is_public: true, updated_by: "actor" }));
    expect(response.status).toBe(status);
    expect(await response.json()).toEqual({ error: message });
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
  });
});
