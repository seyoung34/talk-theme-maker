import { execFileSync } from "node:child_process";
import { createClient } from "@supabase/supabase-js";
import { beforeAll, describe, expect, it } from "vitest";
import { composeRoleDraft } from "@/lib/theme/role/systemStore/classify";
import { makeRow, slotIdOf, squareGeometry } from "@/lib/theme/role/systemStore/testFixtures";
import { isRoleDraftFresh } from "@/lib/theme/role/systemStore/signature";
import { getRoleSaveBaseline, runRoleAuthoritySave } from "@/lib/theme/systemTemplates/saveRoleAuthority";
import { createRoleAuthorityStorageSession, removeObsoleteSystemTemplateStorage } from "@/lib/theme/systemTemplates/supabaseRepository";

// Opt in only against the disposable, isolated local stack. Never load .env files.
const enabled = process.env.ROLE_SMOKE === "1";
describe.skipIf(!enabled)("isolated role-authority PostgREST smoke", () => {
  const url = "http://127.0.0.1:55421";
  const anon = process.env.ROLE_SMOKE_ANON ?? (enabled ? "" : "disabled");
  const service = process.env.ROLE_SMOKE_SERVICE ?? (enabled ? "" : "disabled");
  const admin = createClient(url, anon, { auth: { persistSession: false } });
  const privileged = createClient(url, service, { auth: { persistSession: false } });
  const bundle = crypto.randomUUID();
  const android = crypto.randomUUID();
  const ios = crypto.randomUUID();
  const must = <T,>(r: { data: T; error: unknown }): T => { if (r.error) throw r.error; return r.data; };

  beforeAll(async () => {
    if (!anon || !service) throw new Error("Local keys required");
    const email = `smoke-${crypto.randomUUID()}@example.invalid`;
    const password = crypto.randomUUID();
    const created = await privileged.auth.admin.createUser({ email, password, email_confirm: true });
    if (created.error) throw created.error;
    const user = created.data.user;
    if (!user || !/^[0-9a-f-]{36}$/.test(user.id)) throw new Error("Local user creation failed");
    execFileSync("docker", ["exec", "supabase_db_tt-role-smoke", "psql", "-U", "postgres", "-d", "postgres", "-c", `insert into public.admin_profiles(user_id,email,role) values ('${user.id}','smoke@example.invalid','admin')`], { stdio: "ignore" });
    const login = await admin.auth.signInWithPassword({ email, password });
    if (login.error) throw login.error;
    must(await admin.from("system_template_bundles").insert({ id: bundle, title: "Synthetic smoke" }));
    const rows = [["android", android], ["ios", ios]] as const;
    must(await admin.from("system_template_variants").insert(rows.map(([platform, id]) => makeRow(platform, { id, bundleId: bundle, colors: { main_title_color: "#FF010203" }, geometry: { bubble_me_1: squareGeometry } }))));
  }, 30000);

  it("changes only the active bubble and preserves the other variant's gallery timestamp", async () => {
    const baseline = await getRoleSaveBaseline(admin as never, bundle);
    const editorBaseline = composeRoleDraft(baseline.before.base, baseline.before.overrides.android);
    const editorRoleDraft = structuredClone(editorBaseline);
    editorRoleDraft.bubble.flipX.bubble_me_1 = true;
    const result = await runRoleAuthoritySave({ supabase: admin as never, bundleId: bundle, variantId: android, platform: "android", bundlePayload: { title: "Synthetic smoke" }, editorBaseline, editorRoleDraft }, {
      openStorageSession: () => ({ uploadPlanned: async () => ({}), bake: async ({ previous }) => ({ metadata: previous, stale: false }), discard: async () => {} }), cleanupVariantStorage: async () => {},
    });
    expect(result.result.partial.ok).toEqual(["android"]);
    const after = await getRoleSaveBaseline(admin as never, bundle);
    expect(after.rows.find(row => row.id === ios)).toEqual(baseline.rows.find(row => row.id === ios));
  }, 30000);

  it("enforces anonymous visibility on the private synthetic bundle", async () => {
    const guest = createClient(url, anon, { auth: { persistSession: false, storageKey: "smoke-guest" } });
    expect(must(await guest.from("system_template_bundles").select("id").eq("id", bundle))).toEqual([]);
    expect(must(await guest.from("system_template_variants").select("id").eq("bundle_id", bundle))).toEqual([]);
  });

  it("patches both common color slots through the real server and checks timestamp CAS", async () => {
    const baseline = await getRoleSaveBaseline(admin as never, bundle);
    const editorBaseline = composeRoleDraft(baseline.before.base, baseline.before.overrides.android);
    const editorRoleDraft = structuredClone(editorBaseline);
    editorRoleDraft.colors.main_title_color = "#FFABCDEF";
    const result = await runRoleAuthoritySave({ supabase: admin as never, bundleId: bundle, variantId: android, platform: "android", bundlePayload: { title: "Synthetic smoke" }, editorBaseline, editorRoleDraft }, {
      openStorageSession: () => ({ uploadPlanned: async () => ({}), bake: async ({ previous }) => ({ metadata: previous, stale: false }), discard: async () => {} }),
      cleanupVariantStorage: async () => {},
    });
    expect(result.result.partial.ok.sort()).toEqual(["android", "ios"]);
    const after = await getRoleSaveBaseline(admin as never, bundle);
    for (const previous of baseline.rows) {
      const current = after.rows.find(row => row.id === previous.id)!;
      const key = slotIdOf("main_title_color", previous.platform);
      expect(current.colors).toEqual({ ...(previous.colors as object), [key]: "#FFABCDEF" });
      expect(current.candidate_selections).toEqual(previous.candidate_selections);
      expect(current.bubble_edits).toEqual(previous.bubble_edits);
      expect(current.upload_refs).toEqual(previous.upload_refs);
    }
    const old = baseline.rows.find(row => row.id === android)!;
    const missed = must(await admin.from("system_template_variants").update({ colors: old.colors }).eq("id", android).eq("updated_at", old.updated_at).select("id"));
    expect(missed).toHaveLength(0);
    const fresh = must(await admin.from("system_template_variants").select("updated_at").eq("id", android).single());
    const matched = must(await admin.from("system_template_variants").update({ colors: result.activeRow.colors }).eq("id", android).eq("updated_at", fresh!.updated_at).select("id"));
    expect(matched).toHaveLength(1);
  }, 30000);

  it("saves a single-platform bundle, leaves the other signature null, and falls back from stale authority", async () => {
    const single = crypto.randomUUID();
    const id = crypto.randomUUID();
    must(await admin.from("system_template_bundles").insert({ id: single, title: "Single", status: "published", visibility: "public" }));
    must(await admin.from("system_template_variants").insert(makeRow("android", { id, bundleId: single, colors: { main_title_color: "#FF010203" } })));
    const initial = await getRoleSaveBaseline(admin as never, single);
    const editorBaseline = composeRoleDraft(initial.before.base, initial.before.overrides.android);
    const editorRoleDraft = structuredClone(editorBaseline);
    editorRoleDraft.colors.main_title_color = "#FFABCDEF";
    await runRoleAuthoritySave({ supabase: admin as never, bundleId: single, variantId: id, platform: "android", bundlePayload: { title: "Single" }, editorBaseline, editorRoleDraft }, {
      openStorageSession: () => ({ uploadPlanned: async () => ({}), bake: async ({ previous }) => ({ metadata: previous, stale: false }), discard: async () => {} }), cleanupVariantStorage: async () => {},
    });
    const variants = must(await admin.from("system_template_variants").select("id").eq("bundle_id", single));
    expect(variants).toHaveLength(1);
    const stored = must(await admin.from("system_template_bundles").select("id,role_draft,role_draft_schema,role_draft_sigs").eq("id", single).single());
    expect(stored!.role_draft_sigs.ios).toBeNull();
    const refreshed = await getRoleSaveBaseline(admin as never, single);
    expect(await isRoleDraftFresh(stored!, refreshed.rows)).toBe(true);
    const fresh = refreshed.fresh;
    must(await admin.from("system_template_variants").update({ colors: { main_title_color: "#FF112233" } }).eq("id", id));
    expect((await getRoleSaveBaseline(admin as never, single)).fresh).toBe(false);
    expect(fresh).toBe(true);
  }, 30000);

  it("rejects a competing save after its baseline becomes stale", async () => {
    const baseline = await getRoleSaveBaseline(admin as never, bundle);
    const editorBaseline = composeRoleDraft(baseline.before.base, baseline.before.overrides.android);
    const editorRoleDraft = structuredClone(editorBaseline);
    editorRoleDraft.colors.main_title_color = "#FF223344";
    let release!: () => void;
    let ready!: () => void;
    const held = new Promise<void>(resolve => { release = resolve; });
    const arrived = new Promise<void>(resolve => { ready = resolve; });
    const deps = (wait: boolean) => ({ openStorageSession: () => ({ uploadPlanned: async () => ({}), bake: async ({ previous }: { previous: unknown }) => { if (wait) { ready(); await held; } return { metadata: previous, stale: false }; }, discard: async () => {} }), cleanupVariantStorage: async () => {} });
    const input = { supabase: admin as never, bundleId: bundle, variantId: android, platform: "android" as const, bundlePayload: { title: "Synthetic smoke" }, editorBaseline, editorRoleDraft };
    const slow = runRoleAuthoritySave(input, deps(true));
    await arrived;
    const fastDraft = structuredClone(editorBaseline);
    fastDraft.colors.main_title_color = "#FF556677";
    await runRoleAuthoritySave({ ...input, editorRoleDraft: fastDraft }, deps(false));
    release();
    await expect(slow).rejects.toMatchObject({ name: "RoleAuthorityConflictError" });
    const final = await getRoleSaveBaseline(admin as never, bundle);
    expect(composeRoleDraft(final.before.base, final.before.overrides.android).colors.main_title_color).toBe("#FF556677");
  }, 30000);

  it("replaces an image in its own revision and removes its old object", async () => {
    const id = crypto.randomUUID();
    const otherId = crypto.randomUUID();
    const single = crypto.randomUUID();
    const oldPath = `system-templates/${id}/revisions/old/main_background/old.png`;
    must(await admin.from("system_template_bundles").insert({ id: single, title: "Image" }));
    must(await admin.storage.from("theme-assets").upload(oldPath, new Blob(["old"], { type: "image/png" })));
    must(await admin.from("system_template_variants").insert(makeRow("android", { id, bundleId: single, images: { main_background: [{ n: "old", storagePath: oldPath }] } })));
    const otherPath = `system-templates/${otherId}/revisions/old/other.png`;
    must(await admin.storage.from("theme-assets").upload(otherPath, new Blob(["other"], { type: "image/png" })));
    must(await admin.from("system_template_variants").insert(makeRow("ios", { id: otherId, bundleId: single, images: { main_background: [{ n: "other", storagePath: otherPath }] } })));
    const baseline = await getRoleSaveBaseline(admin as never, single);
    const otherBefore = baseline.rows.find(row => row.id === otherId)!;
    const editorBaseline = composeRoleDraft(baseline.before.base, baseline.before.overrides.android);
    const editorRoleDraft = structuredClone(editorBaseline);
    editorRoleDraft.uploads.main_background = [{ id: "main_background:upload:new", file: new File(["new"], "new.png", { type: "image/png" }) }];
    editorRoleDraft.remoteUploadRefs.main_background = [];
    editorRoleDraft.selections.main_background = "main_background:upload:new";
    const result = await runRoleAuthoritySave({ supabase: admin as never, bundleId: single, variantId: id, platform: "android", bundlePayload: { title: "Image" }, editorBaseline, editorRoleDraft }, {
      openStorageSession: (variant, revision) => {
        const real = createRoleAuthorityStorageSession(admin as never, variant, revision);
        return { ...real, uploadPlanned: uploads => real.uploadPlanned(uploads.map(upload => ({ ...upload, publishCatalog: false }))), bake: async ({ previous }) => ({ metadata: previous, stale: false }) };
      },
      cleanupVariantStorage: (variant, previous, next) => removeObsoleteSystemTemplateStorage(admin as never, variant, previous as never, next.uploadRefs as never, next.previewMetadata as never),
    });
    const refs = result.activeRow.upload_refs as Record<string, { storagePath: string }[]>;
    expect(result.result.skipped).toEqual([]);
    expect(result.result.partial.ok).toContain("android");
    const path = refs[slotIdOf("main_background", "android")][0].storagePath;
    expect(path.startsWith(`system-templates/${id}/revisions/`)).toBe(true);
    expect(path).not.toBe(oldPath);
    const signed = must(await admin.storage.from("theme-assets").createSignedUrl(path, 60));
    expect(new URL(signed!.signedUrl).hostname).toBe("127.0.0.1");
    expect((await fetch(signed!.signedUrl)).ok).toBe(true);
    const old = must(await admin.storage.from("theme-assets").list(`system-templates/${id}/revisions/old/main_background`));
    expect(old!.some(entry => entry.name === "old.png")).toBe(false);
    const otherAfter = (await getRoleSaveBaseline(admin as never, single)).rows.find(row => row.id === otherId)!;
    expect(otherAfter.upload_refs).toEqual(otherBefore.upload_refs);
    expect(otherAfter.updated_at).toBe(otherBefore.updated_at);
    const otherSigned = must(await admin.storage.from("theme-assets").createSignedUrl(otherPath, 60));
    expect(new URL(otherSigned!.signedUrl).hostname).toBe("127.0.0.1");
    expect((await fetch(otherSigned!.signedUrl)).ok).toBe(true);
  }, 30000);
});
