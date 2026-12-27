import { expect, it, vi } from "vitest";
import { GET } from "./route";
import LegacyInquiryPage from "@/app/admin/(console)/inquiries/[id]/page";

vi.mock("@/lib/notices/adminApi", () => ({ denyNonAdmin: async () => null }));
vi.mock("@/lib/supabase/auth", () => ({}));
vi.mock("@/lib/supabase/server", () => ({
  createAdminClient: () => ({
    from: () => ({ select: () => ({ eq: () => ({
      maybeSingle: async () => ({ data: { id: "one" } }),
      order: async () => ({ error: { message: "DB error" } }),
    }) }) }),
  }),
}));

it("대화 조회 실패를 빈 대화로 반환하지 않는다", async () => {
  const response = await GET(new Request("http://localhost"), { params: Promise.resolve({ id: "one" }) });
  expect(response.status).toBe(500);
  expect(await response.json()).toEqual({ error: "문의 대화를 불러오지 못했습니다." });
});

it("기존 알림 주소를 문의 선택 쿼리로 이동한다", async () => {
  await expect(LegacyInquiryPage({ params: Promise.resolve({ id: "a&b" }) }))
    .rejects.toMatchObject({ digest: expect.stringContaining("/admin/inquiries?id=a%26b;") });
});
