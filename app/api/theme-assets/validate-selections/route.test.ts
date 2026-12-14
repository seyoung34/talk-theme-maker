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
  it.each([null, 1, "invalid", {}, { slotId: null }, { slotId: slot.id, assetId: null }])("비정상 원소 %j는 400으로 거절한다", async (invalid) => {
    const req = new Request("http://localhost", { method: "POST", body: JSON.stringify({ platform: "android", items: [invalid] }) });
    expect((await POST(req)).status).toBe(400);
    expect(mocks.read).not.toHaveBeenCalled();
  });
  it.each(["{", "null", "[]", "123"])("잘못된 JSON 또는 본문 %s는 400으로 거절한다", async (body) => {
    expect((await POST(new Request("http://localhost", { method: "POST", body }))).status).toBe(400);
    expect(mocks.read).not.toHaveBeenCalled();
  });
  it.each([true, false])("tpl: 멤버십을 export와 같은 조회 및 role 규칙으로 검증한다 (일치=%s)", async (matching) => {
    const actual = await vi.importActual<typeof import("@/lib/theme/assetCatalog/workerResolve")>("@/lib/theme/assetCatalog/workerResolve");
    mocks.read.mockImplementation(actual.readCatalogAssetAccess);
    const templateItem = { slotId: slot.id, assetId: "tpl:entry" };
    mocks.templates.mockResolvedValue([{ logicalAssetId: templateItem.assetId, platform: "android", resourceRoles: [matching ? slot.role : "main_background"] }]);
    expect(await (await POST(request([templateItem]))).json()).toEqual({ denied: matching ? [] : [templateItem] });
    expect(mocks.templates).toHaveBeenCalledExactlyOnceWith({ uploadEntryIds: ["entry"], userId: "user" });
  });
  it("Android variant에만 기록된 템플릿 말풍선 에셋은 iOS 말풍선에서 유지하고 다른 슬롯에서는 해제한다", async () => {
    const actual = await vi.importActual<typeof import("@/lib/theme/assetCatalog/workerResolve")>("@/lib/theme/assetCatalog/workerResolve");
    mocks.read.mockImplementation(actual.readCatalogAssetAccess);
    mocks.templates.mockResolvedValue([{ logicalAssetId: "tpl:entry", platform: "android", resourceRoles: ["bubble_me_1"] }]);
    const iosSlots = getThemeSlots("ios");
    const bubble = iosSlots.find((candidate) => candidate.role === "bubble_you_2")!;
    const background = iosSlots.find((candidate) => candidate.role === "main_background")!;
    const ok = { slotId: bubble.id, assetId: "tpl:entry" };
    const bad = { slotId: background.id, assetId: "tpl:entry" };
    const req = new Request("http://localhost", { method: "POST", body: JSON.stringify({ platform: "ios", items: [ok, bad] }) });
    expect(await (await POST(req)).json()).toEqual({ denied: [bad] });
  });
});
