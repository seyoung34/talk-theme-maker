import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { GET } from "./route";
import { GET as preview } from "./[id]/preview/route";

const mocks = vi.hoisted(() => ({ auth: vi.fn(), from: vi.fn(), resolve: vi.fn() }));
vi.mock("@/lib/supabase/auth", () => ({ getCurrentAdmin: mocks.auth }));
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: () => ({ from: mocks.from }) }));
vi.mock("@/lib/theme/export/asyncExportStatus", () => ({ resolveExportDownload: mocks.resolve }));

const id = "01234567-1234-1234-1234-123456789abc";
const request = new Request("https://example.org/api/admin/exports?platform=android&status=succeeded");
const context = { params: Promise.resolve({ id }) };
const row = { id, user_id: "12345678-private", status: "succeeded", platform: "android", file_name: "theme.apk", output_bytes: 20, error_code: null };
const query = {
  select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), order: vi.fn().mockReturnThis(), or: vi.fn().mockReturnThis(),
  limit: vi.fn().mockResolvedValue({ data: [row] }), maybeSingle: vi.fn().mockResolvedValue({ data: row }),
};
beforeEach(() => {
  vi.clearAllMocks();
  mocks.auth.mockResolvedValue({ configured: true, user: {}, profile: {} });
  mocks.from.mockReturnValue(query);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it.each([401, 403])("blocks both routes before database reads (%i)", async status => {
  mocks.auth.mockResolvedValue({ configured: true, user: status === 401 ? null : {}, profile: null });
  expect((await GET(request)).status).toBe(status);
  expect((await preview(request, context)).status).toBe(status);
  expect(mocks.from).not.toHaveBeenCalled();
});
it("filters before limiting and abbreviates owner IDs", async () => {
  expect(await (await GET(request)).json()).toEqual([{ ...row, user_id: "12345678", expired: false, previewable: true }]);
  expect(query.eq.mock.calls).toEqual([["platform", "android"], ["status", "succeeded"]]);
  expect(query.order).toHaveBeenCalledWith("created_at", { ascending: false });
  expect(query.limit).toHaveBeenCalledWith(50);
});
it("searches job and owner IDs by uuid prefix and returns nothing for other text", async () => {
  await GET(new Request("https://example.org/api/admin/exports?q=12345678"));
  expect(query.or).toHaveBeenCalledWith(
    "and(id.gte.12345678-0000-0000-0000-000000000000,id.lte.12345678-ffff-ffff-ffff-ffffffffffff)," +
    "and(user_id.gte.12345678-0000-0000-0000-000000000000,user_id.lte.12345678-ffff-ffff-ffff-ffffffffffff)",
  );
  query.or.mockClear();
  expect(await (await GET(new Request("https://example.org/api/admin/exports?q=a),id.neq.0"))).json()).toEqual([]);
  expect(query.or).not.toHaveBeenCalled();
});

it("maps failed and expired jobs to unavailable", async () => {
  query.maybeSingle.mockResolvedValueOnce({ data: { ...row, status: "failed" } });
  expect((await preview(request, context)).status).toBe(410);
  expect(mocks.resolve).not.toHaveBeenCalled();
  mocks.resolve.mockResolvedValue({ kind: "expired" });
  expect((await preview(request, context)).status).toBe(410);
  expect(mocks.resolve).toHaveBeenCalledWith(row.user_id, id, row.platform);
});
it("streams privately and handles deletion after signing", async () => {
  mocks.resolve.mockResolvedValue({ kind: "ready", downloadUrl: "https://example.org/private" });
  vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(new Response(null, { status: 404 }))
    .mockResolvedValueOnce(new Response("ok")).mockResolvedValueOnce(new Response("large", { headers: { "content-length": "70000000" } })));
  expect((await preview(request, context)).status).toBe(410);
  const response = await preview(request, context);
  expect(response.headers.get("cache-control")).toContain("no-store");
  expect(await response.text()).toBe("ok");
  expect((await preview(request, context)).status).toBe(413);
});

it("uses Workers manual redirects and never logs signed URLs", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const downloadUrl = "https://storage.googleapis.com/output/job/theme.apk?X-Goog-Signature=secret";
  mocks.resolve.mockResolvedValue({ kind: "ready", downloadUrl, fileName: row.file_name });
  const fetchMock = vi.fn().mockResolvedValueOnce(Response.redirect("https://example.org"))
    .mockRejectedValueOnce(new TypeError(downloadUrl));
  vi.stubGlobal("fetch", fetchMock);
  expect((await preview(request, context)).status).toBe(502);
  expect(fetchMock).toHaveBeenCalledExactlyOnceWith(downloadUrl, expect.objectContaining({ redirect: "manual" }));
  expect((await preview(request, context)).status).toBe(502);
  expect(log.mock.calls.map(call => call[1].code)).toEqual([302, "type_error"]);
  expect(JSON.stringify(log.mock.calls)).not.toContain("secret");
});

it.each(["bytes=2-1", "bytes=-0", "bytes=0-1,3-4", "bytes=0-67108864", "bytes=20-21", "items=1-2"])("rejects %s", async range => {
  expect((await preview(new Request(request.url, { headers: { range } }), context)).status).toBe(416);
  expect(mocks.resolve).not.toHaveBeenCalled();
});

it.each(["bytes=-2", "bytes=53477374-53477375"])("streams %s from a 51 MiB APK", async range => {
  query.maybeSingle.mockResolvedValueOnce({ data: { ...row, output_bytes: 51 * 1024 * 1024 } });
  mocks.resolve.mockResolvedValue({ kind: "ready", downloadUrl: "https://example.org/private" });
  const headers = { "Content-Range": "bytes 53477374-53477375/53477376", "Content-Length": "2" };
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("ok", { status: 206, headers })));
  const response = await preview(new Request(request.url, { headers: { range } }), context);
  expect(fetch).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ headers: { Range: range } }));
  expect(response.status).toBe(206);
  expect(response.headers.get("accept-ranges")).toBe("bytes");
  for (const [key, value] of Object.entries(headers)) expect(response.headers.get(key)).toBe(value);
  expect(await response.text()).toBe("ok");
});

it("excludes exports seven days after completion before signing", async () => {
  const old = { ...row, completed_at: new Date(Date.now() - 7 * 86400000).toISOString() };
  query.limit.mockResolvedValueOnce({ data: [old] });
  expect(await (await GET(request)).json()).toMatchObject([{ expired: true, previewable: false }]);
  query.maybeSingle.mockResolvedValueOnce({ data: old });
  expect((await preview(request, context)).status).toBe(410);
  expect(mocks.resolve).not.toHaveBeenCalled();
});
