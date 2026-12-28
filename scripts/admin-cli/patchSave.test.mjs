import { expect, it, vi } from "vitest";
import {
  makeRow,
  slotIdOf,
  squareGeometry,
} from "../../lib/theme/role/systemStore/testFixtures";
import { materializeVariants } from "../../lib/theme/role/systemStore/materialize";
import { planPendingUploads } from "../../lib/theme/role/systemStore/uploadPlan";
import { variantPrefix } from "../../lib/theme/role/systemStore/uploadGuards";
import { buildSystemRoleDraft } from "../../lib/theme/role/systemStore/draft";
import { planPatch, commitPatch } from "./harness/patch";
import { runRoleAuthoritySave } from "../../lib/theme/systemTemplates/saveRoleAuthority";

vi.mock("../../lib/supabase/client", () => ({ createClient: () => ({}) }));
// Auto colours may look up stored images; there is no storage behind these tests.
vi.mock("../../lib/theme/systemTemplates/adminSignedUrls", () => ({
  createAdminThemeAssetSignedUrls: async () => ({}),
}));
vi.stubGlobal("fetch", async () => new Response("png"));
vi.mock("../../lib/theme/systemTemplates/saveRoleAuthority", () => ({
  runRoleAuthoritySave: vi.fn(),
}));

it("checks the actual DB patch and keeps previous storage for restore", async () => {
  const bundle = { id: "bundle-1", title: "Test", updated_at: "1" };
  const variants = ["android", "ios"].map((platform) => ({
    ...makeRow(platform),
    updated_at: "1",
  }));
  const current = { bundle, variants };
  const changes = [{ role: "main_title_color", color: "#123456" }];
  const { plan } = await planPatch({ current, changes, render: false });
  expect(plan).toHaveLength(2);
  expect(runRoleAuthoritySave).not.toHaveBeenCalled();
  runRoleAuthoritySave.mockResolvedValueOnce({ result: { ok: true } });
  await commitPatch();
  const [input, deps] = runRoleAuthoritySave.mock.calls[0];
  const { base, overrides } = buildSystemRoleDraft(bundle, variants).draft;
  expect(
    deps.prepareBatch({ before: { base, overrides }, rows: variants }).changes,
  ).toHaveLength(2);
  expect(() =>
    deps.prepareBatch({ before: { base, overrides }, rows: [] }),
  ).toThrow(/stale/);
  expect(() => deps.validatePatches({})).toThrow(/missing/);
  expect(deps.expectedBundleUpdatedAt).toBe("1");
  const storage = vi.fn();
  input.supabase.storage = { from: storage };
  await deps.cleanupVariantStorage("id", { uploadRefs: { old: true } }, {});
  expect(storage).not.toHaveBeenCalled();
});

const rowsOf = (spec) =>
  ["android", "ios"].map((platform) => ({
    ...makeRow(platform, spec(platform)),
    updated_at: "1",
  }));
const image = (role, sha, platform) => ({
  role,
  sha,
  platform,
  name: sha + ".png",
  base64: "aGk=",
});
const stored = (n, platform) => [
  {
    n,
    storagePath: variantPrefix("bundle-1-" + platform) + n + ".png",
  },
];

/** Plans a patch and returns the role draft that commit would save, as DB-shaped changes. */
async function savedBy(variants, changes) {
  const bundle = { id: "bundle-1", title: "Test", updated_at: "1" };
  const current = { bundle, variants };
  const planned = await planPatch({ current, changes, render: false });
  expect(planned.error).toBeUndefined();
  runRoleAuthoritySave.mockClear();
  runRoleAuthoritySave.mockResolvedValueOnce({ result: { ok: true } });
  await commitPatch();
  const [, deps] = runRoleAuthoritySave.mock.calls[0];
  const { draft: before } = buildSystemRoleDraft(bundle, variants);
  const { after } = deps.prepareBatch({
    before: { base: before.base, overrides: before.overrides },
    rows: variants,
  });
  const { patches, skipped } = materializeVariants({
    before,
    after,
    rows: variants,
    ids: before.ids,
  });
  const { plans } = planPendingUploads({
    after,
    rows: variants,
    active: "android",
    skipped,
    revisionId: "test",
  });
  return { patches, plans };
}

it.each([
  ["chat_background", "main_background"],
  ["bubble_me_2", "bubble_me_1"],
])("keeps a %s upload that %s shares", async (source, sharer) => {
  const variants = rowsOf((platform) => ({
    images: { [source]: stored("old", platform) },
    selections: { [sharer]: slotIdOf(source, platform) + ":upload:old" },
  }));
  const change = source.startsWith("bubble")
    ? { ...image(source, "new", "android"), geometry: squareGeometry }
    : image(source, "new");
  const { patches, plans } = await savedBy(variants, [change]);
  const slot = slotIdOf(source, "android");
  const plan = plans.find((p) => p.platform === "android" && p.slot === slot);
  expect(plan.refs.map((r) => r.id)).toEqual([
    slot + ":upload:old",
    slot + ":upload:new",
  ]);
  expect(plan.selection).toBe(slot + ":upload:new");
  expect(
    patches.android?.candidate_selections?.[slotIdOf(sharer, "android")],
  ).toBeUndefined();
});

it("clears a stale flip when a bubble image is replaced", async () => {
  const variants = rowsOf((platform) => ({
    images: { bubble_me_1: stored("old", platform) },
    flipX: { bubble_me_1: true },
  }));
  const { patches } = await savedBy(variants, [
    { ...image("bubble_me_1", "new", "android"), geometry: squareGeometry },
  ]);
  expect(patches.android.bubble_edits.flipX).toEqual({});
  expect(patches.ios).toBeUndefined();
});

it("releases a lone legacy launcher background for a new theme icon", async () => {
  const variants = rowsOf((platform) =>
    platform === "android"
      ? { images: { launcher_background: stored("legacy", platform) } }
      : {},
  );
  const { patches } = await savedBy(variants, [image("theme_icon", "new")]);
  const slot = slotIdOf("launcher_background", "android");
  expect(patches.android.candidate_selections[slot]).toBe(slot + ":base");
});

it("plans an image together with an already selected manual color", async () => {
  const variants = rowsOf(() => ({
    colors: { main_title_color: "#FF223344" },
    selections: { main_title_color: "base" },
  }));
  const bundle = { id: "bundle-1", title: "Test", updated_at: "1" };
  const color = { role: "main_title_color", color: "#123456" };
  const planned = await planPatch({
    current: { bundle, variants },
    changes: [image("main_background", "new"), color],
    render: false,
  });
  expect(planned.error).toBeUndefined();
  expect(
    planned.plan.filter((i) => i.role === "main_title_color"),
  ).toHaveLength(2);
});

it("warns for colors that none of the four screens draw", async () => {
  const bundle = { id: "bundle-1", title: "Test", updated_at: "1" };
  const changes = [
    "chat_send_button_color",
    "chat_send_icon_color",
    "chat_unread_count_color",
    "main_body_cell_color",
  ].map((role) => ({
    role,
    color: "#123456",
    ...(role === "main_body_cell_color" && { platform: "android" }),
  }));
  const planned = await planPatch({
    current: { bundle, variants: rowsOf(() => ({})) },
    changes,
    render: false,
  });
  expect(planned.error).toBeUndefined();
  expect(planned.plan.length).toBeGreaterThan(0);
  expect(
    planned.plan.every((i) => i.warning?.includes("unrendered_in_4screen")),
  ).toBe(true);
});
