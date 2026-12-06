// Deterministic browser-only responses; no remote database, export or paid API.
export async function installMockRoutes(context, baseURL) {
  await context.route("**/*", async route => {
    const url = new URL(route.request().url());
    if (url.origin !== new URL(baseURL).origin) return route.abort();
    const json = body => route.fulfill({ json: body });
    if (url.pathname === "/api/session") return json({ user: { id: "capture", email: "capture@local.test" }, isAdmin: false });
    if (url.pathname === "/api/me") return json({ user: { id: "capture", email: "capture@local.test" }, credits: 10, isAdmin: false });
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
      return json({ signedUrls: Object.fromEntries(paths.map(path => [path, `${baseURL}/template-assets/basic/android/${path}`])) });
    }
    if (url.pathname.startsWith("/api/export/") || url.pathname.startsWith("/api/ai/")) return route.abort();
    return route.continue();
  });
}
