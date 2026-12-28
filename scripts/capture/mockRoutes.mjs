// Deterministic browser-only responses; no remote database, export or paid API.
import { fileURLToPath } from "node:url";

export async function installMockRoutes(context, baseURL) {
  await context.route("**/*", async route => {
    const url = new URL(route.request().url());
    if (url.origin !== new URL(baseURL).origin) return route.abort();
    const json = body => route.fulfill({ json: body });
    if (url.pathname === "/api/session") return json({ user: { id: "capture", email: "capture@local.test" }, isAdmin: false });
    if (url.pathname === "/api/me") return json({ user: { id: "capture", email: "capture@local.test" }, credits: 10, isAdmin: false,
      exportQuota: { used: 0, limit: 1, remaining: 1, overflowMode: 'block' } });
    if (url.pathname.includes("signup-bonus")) return json({ granted: false });
    if (url.pathname === "/api/theme-assets/recommended") {
      const role = url.searchParams.get("slotRole");
      const icon = url.searchParams.get("assetKind") === "icon";
      const bubble = url.searchParams.get("assetKind") === "bubble";
      const file = icon ? "theme_maintab_ico_more_image.png" : bubble ? "theme_chatroom_bubble_me_01_image.png" : "theme_splash_image.png";
      return json({ items: [{ id: `capture-${role}`, slotRole: role, platform: "android",
        assetKind: url.searchParams.get("assetKind"), title: icon ? "기본 아이콘" : bubble ? "기본 말풍선" : "파스텔 글라스",
        tags: [], fileName: file, mimeType: "image/png", storagePath: file,
        previewUrl: `${baseURL}/template-assets/basic/android/${file}`, enabled: true, createdAt: 1, updatedAt: 1 }] });
    }
    if (url.pathname === "/api/theme-assets/signed-urls") {
      const { paths } = route.request().postDataJSON();
      return json({ signedUrls: Object.fromEntries(paths.map(path => [path,
        path.startsWith("capture-dark/") ? `${baseURL}/${path}` : `${baseURL}/template-assets/basic/android/${path}`])) });
    }
    const dark = url.pathname.match(/^\/capture-dark\/([a-z0-9_]+\.png)$/);
    if (dark) return route.fulfill({ path: fileURLToPath(new URL(`./dark/${dark[1]}`, import.meta.url)) });
    if (url.pathname === "/api/ai/config") return json({ engineConfigured: true, canRevise: true, billing: null });
    if (url.pathname === "/api/ai/consent") return json({ consented: true, version: "capture" });
    if (url.pathname === "/api/ai/jobs") return json(route.request().method() === "POST"
      ? { jobId: "job-capture", created: true } : { items: [], nextCursor: null });
    if (url.pathname === "/api/ai/jobs/job-capture") return json({ id: "job-capture", status: "queued", done: false, steps: [], issues: [] });
    if (url.pathname.startsWith("/api/export/") || url.pathname.startsWith("/api/ai/")) return route.abort();
    return route.continue();
  });
}
