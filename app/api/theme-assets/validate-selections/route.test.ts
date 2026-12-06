import { describe, expect, it, vi, beforeEach } from "vitest";
import { getThemeSlots } from "@/lib/theme/templates";
const mocks = vi.hoisted(() => ({ read: vi.fn(), templates: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: "user" } } }) } }) }));
vi.mock("@/lib/theme/assetCatalog/edgeRegistryStore", () => ({ createEdgeRegistryStore: () => ({ findTemplateAssetExportAccess: mocks.templates }) }));
vi.mock("@/lib/theme/assetCatalog/workerResolve", async (original) => ({ ...await original<object>(), readCatalogAssetAccess: mocks.read }));
import { POST } from "./route";

describe("추천 에셋 사전 검증", () => {
  const slot = getThemeSlots("android").find((slot) => slot.role === "tab_icon_friends")!;
  const item = { slotId: slot.id, assetId: "admin:old" };
  const request = (items = [item]) => new Request("http://localhost/api/theme-assets/validate-selections", { method: "POST", body: JSON.stringify({ platform: "android", items }) });
  beforeEach(() => { vi.clearAllMocks(); mocks.read.mockResolvedValue(new Map()); mocks.templates.mockResolvedValue([]); });
  it("사용할 수 없는 선택만 반환한다", async () => {
    expect(await (await POST(request())).json()).toEqual({ denied: [item] });
  });
  it("시스템 템플릿 멤버십이 보증하는 선택은 유지한다", async () => {
    mocks.templates.mockResolvedValue([{ logicalAssetId: item.assetId, platform: "android", resourceRoles: [slot.role] }]);
    expect(await (await POST(request())).json()).toEqual({ denied: [] });
  });
  it("알 수 없는 슬롯은 조회 전에 거절한다", async () => {
    expect((await POST(request([{ ...item, slotId: "invalid" }]))).status).toBe(400);
    expect(mocks.read).not.toHaveBeenCalled();
  });
});
