import { describe, expect, it, vi } from "vitest";
import { composeRoleDraft } from "@/lib/theme/role/systemStore/classify";
import { buildSystemRoleDraft } from "@/lib/theme/role/systemStore/draft";
import { computeVariantSig } from "@/lib/theme/role/systemStore/signature";
import { bundleOf, makeRow, squareGeometry } from "@/lib/theme/role/systemStore/testFixtures";
import type { RoleDraft } from "@/lib/theme/role/projection";
import type { ThemePlatform } from "@/lib/theme/types";
import { getRoleSaveBaseline, runRoleAuthoritySave, type RoleAuthoritySaveDeps, type RoleAuthoritySaveInput } from "@/lib/theme/systemTemplates/saveRoleAuthority";
import { RoleAuthorityCancelledError, RoleAuthorityConflictError, RoleAuthorityUnavailableError } from "@/lib/theme/systemTemplates/saveRoleAuthorityErrors";

type Row = ReturnType<typeof makeRow> & { preview_metadata: unknown; updated_at: string };
type Inject = { variantUpdate: Partial<Record<ThemePlatform, "error" | "conflict">>; roleUpdateError: boolean; hooks: Record<string, () => void> };

const variantColumns = new Set(["colors", "candidate_selections", "upload_refs", "bubble_edits", "preview_metadata"]);
const stamp = (n: number) => `2026-12-01T00:00:00.${String(n).padStart(6, "0")}+00:00`;

const androidRow = () => makeRow("android", { colors: { main_title_color: "#FF010203" }, geometry: { bubble_me_1: squareGeometry } });
const iosRow = () => makeRow("ios", { colors: { main_title_color: "#FF010203" }, geometry: { bubble_me_1: squareGeometry } });

/** 호출 순서를 events에 남기는 모의 Supabase. 행은 메모리에 있고 updated_at CAS를 흉내 낸다. */
function createFake(rows: ReturnType<typeof makeRow>[], options: { fresh?: boolean; previews?: Partial<Record<ThemePlatform, unknown>> } = {}) {
  const events: string[] = [];
  const writes: { table: string; payload: Record<string, unknown>; id?: string }[] = [];
  const inject: Inject = { variantUpdate: {}, roleUpdateError: false, hooks: {} };
  let version = 0;
  const table: Row[] = rows.map((row) => ({ ...structuredClone(row), preview_metadata: options.previews?.[row.platform as ThemePlatform] ?? null, updated_at: stamp(++version) }));
  const bundle: Record<string, unknown> = { id: "bundle-1", title: "합성", description: null, status: "draft", visibility: "private", pricing_type: "free", price_amount: null, credit_cost: null, tags: [], created_at: "2026-08-22T00:00:00.000Z", updated_at: "2026-08-22T00:00:00.000Z", role_draft: null, role_draft_schema: null, role_draft_sigs: null };
  const seedFresh = async () => {
    const { draft } = buildSystemRoleDraft(bundleOf(), table);
    bundle.role_draft = draft;
    bundle.role_draft_schema = 1;
    bundle.role_draft_sigs = { android: null, ios: null, ...Object.fromEntries(await Promise.all(table.map(async (row) => [row.platform, await computeVariantSig(row)]))) };
  };
  // 훅은 그 호출의 결과가 정해진 뒤에 돈다(그 호출은 옛 값을 보고, 다음 호출부터 바뀐 값을 본다).
  let lastEvent = "";
  const emit = (name: string) => { events.push(name); lastEvent = name; };
  const platformOf = (id: string) => table.find((row) => row.id === id)!.platform as ThemePlatform;

  function from(name: string) {
    let op: "select" | "update" = "select";
    let payload: Record<string, unknown> = {};
    let columns = "";
    const filters: [string, unknown][] = [];
    const b = {
      select(value: string) { columns = value; return b; },
      update(value: Record<string, unknown>) { op = "update"; payload = value; return b; },
      eq(column: string, value: unknown) { filters.push([column, value]); return b; },
      single: () => run(true),
      maybeSingle: () => run(true),
      then: (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) => run(false).then(resolve, reject),
    };
    async function run(single: boolean): Promise<{ data: unknown; error: unknown }> {
      const result = await execute(single);
      inject.hooks[lastEvent]?.();
      return result;
    }
    async function execute(single: boolean): Promise<{ data: unknown; error: unknown }> {
      if (name === "system_template_bundles") {
        if (op === "select") { emit("read:bundle"); return { data: structuredClone(bundle), error: null }; }
        if ("role_draft" in payload) {
          emit("role-update");
          if (inject.roleUpdateError) return { data: null, error: { message: "role down" } };
          Object.assign(bundle, payload);
          writes.push({ table: name, payload });
          return { data: null, error: null };
        }
        emit("bundle-update");
        writes.push({ table: name, payload });
        Object.assign(bundle, payload);
        return { data: structuredClone(bundle), error: null };
      }
      if (name !== "system_template_variants") throw new Error(`unexpected table ${name}`);
      if (op === "select") {
        emit(columns === "id,updated_at" ? "precas" : columns.includes("preview_metadata") ? "read:variants" : "reread:variants");
        const data = table.filter((row) => filters.every(([column, value]) => (row as Record<string, unknown>)[column] === value)).map((row) => structuredClone(columns === "id,updated_at" ? { id: row.id, updated_at: row.updated_at } : row));
        return { data, error: null };
      }
      const id = filters.find(([column]) => column === "id")![1] as string;
      const platform = platformOf(id);
      emit(`variant-update:${platform}`);
      const row = table.find((candidate) => candidate.id === id)!;
      if (inject.variantUpdate[platform] === "error") return { data: null, error: { message: "boom" } };
      const expected = filters.find(([column]) => column === "updated_at")?.[1];
      if (inject.variantUpdate[platform] === "conflict" || (expected !== undefined && expected !== row.updated_at)) return { data: single ? null : [], error: null };
      writes.push({ table: name, payload, id });
      Object.assign(row, payload);
      row.updated_at = stamp(++version);
      return { data: { id: row.id, updated_at: row.updated_at }, error: null };
    }
    return b;
  }
  return { client: { from } as unknown as RoleAuthoritySaveInput["supabase"], events, writes, inject, table, bundle, seedFresh };
}

function setup(rows = [androidRow(), iosRow()], options: Parameters<typeof createFake>[1] = {}) {
  const fake = createFake(rows, options);
  const draft = rows.length ? buildSystemRoleDraft(bundleOf(), rows).draft : undefined;
  const baseline = draft ? composeRoleDraft(draft.base, draft.overrides.android) : ({} as RoleDraft);
  const cleanup = vi.fn(async (variantId: string) => { fake.events.push(`cleanup:${variantId}`); });
  const deps: RoleAuthoritySaveDeps = { cleanupVariantStorage: cleanup, openStorageSession: () => ({ uploadPlanned: async () => ({}), bake: async ({ previous }) => ({ metadata: previous, stale: false }), discard: async () => {} }) };
  const run = (edit: (draft: RoleDraft) => void, platform: ThemePlatform = "android", extra: Partial<RoleAuthoritySaveInput> = {}) => {
    const editor = structuredClone(baseline);
    edit(editor);
    return runRoleAuthoritySave({ supabase: fake.client, bundleId: "bundle-1", variantId: `bundle-1-${platform}`, platform, bundlePayload: { title: "합성", status: "draft" }, editorRoleDraft: editor, editorBaseline: baseline, ...extra }, deps);
  };
  const recolor = (value: string) => (draft: RoleDraft) => { draft.colors.main_title_color = value; };
  return { fake, baseline, cleanup, deps, run, recolor };
}

const writeEvents = (events: string[]) => events.filter((event) => /update|role-update|cleanup/.test(event));
const editUpload = (draft: RoleDraft) => {
  draft.uploads.main_background = [{ id: "main_background:upload:1", file: new File(["x"], "x.png") }];
  draft.selections.main_background = "main_background:upload:1";
  draft.colors.main_title_color = "#FFABCDEF";
};
const propagation = { propagateRoles: ["main_background"] };
function trackSessions(fake: ReturnType<typeof createFake>, deps: RoleAuthoritySaveDeps) {
  deps.openStorageSession = id => ({
    uploadPlanned: async () => { fake.events.push(`upload:${id}`); return {}; },
    bake: async () => { fake.events.push(`bake:${id}`); return { metadata: { baked: id }, stale: false }; },
    discard: async () => { fake.events.push(`discard:${id}`); },
  });
}

describe("runRoleAuthoritySave", () => {
  it("asks about the actual changed roles before any write and stops on cancellation", async () => {
    const { fake, deps, run, recolor } = setup();
    const openStorage = vi.spyOn(deps, "openStorageSession");
    fake.bundle.status = "published";
    fake.bundle.visibility = "public";
    const confirmRoleChanges = vi.fn(async () => false);
    await expect(run(recolor("#FF123456"), "android", { confirmRoleChanges })).rejects.toBeInstanceOf(RoleAuthorityCancelledError);
    expect(confirmRoleChanges).toHaveBeenCalledWith(expect.arrayContaining([{ platform: "android", role: "main_title_color" }, { platform: "ios", role: "main_title_color" }]));
    expect(writeEvents(fake.events)).toEqual([]);
    expect(fake.writes).toEqual([]);
    expect(openStorage).not.toHaveBeenCalled();
  });
  it.each([["draft", "public"], ["published", "private"]])("%s / %s 저장은 확인 없이 진행한다", async (status, visibility) => {
    const { fake, run, recolor } = setup();
    Object.assign(fake.bundle, { status, visibility });
    const confirmRoleChanges = vi.fn(async () => true);
    await run(recolor("#FF123456"), "android", { confirmRoleChanges, bundlePayload: { title: "합성", status, visibility } });
    expect(confirmRoleChanges).not.toHaveBeenCalled();
    expect(fake.writes.some(write => write.table === "system_template_variants")).toBe(true);
  });
  it("reports roles applied to all changed variants", async () => {
    const { run, recolor } = setup();
    const { result } = await run(recolor("#FF123456"));
    expect(result.appliedRoles).toContain("main_title_color");
  });
  it.each(["error", "conflict"] as const)("discards only the opposite session after its %s", async failure => {
    const { fake, deps, run } = setup();
    trackSessions(fake, deps);
    fake.inject.variantUpdate.ios = failure;
    const { result } = await run(editUpload, "android", propagation);
    expect(result.partial.failed[0]).toMatchObject({ platform: "ios", reason: failure === "conflict" ? "cas-conflict" : "error" });
    expect(result.appliedRoles).not.toContain("main_background");
    expect(fake.events.filter(event => event.startsWith("upload:"))).toEqual(["upload:bundle-1-android", "upload:bundle-1-ios"]);
    expect(fake.events.filter(event => event.startsWith("discard:"))).toEqual(["discard:bundle-1-ios"]);
    expect(fake.events.indexOf("discard:bundle-1-ios")).toBeGreaterThan(fake.events.indexOf("variant-update:ios"));
    expect(fake.events).toContain("variant-update:android");
  });

  it.each([
    ["active-prefix-reference", "system-templates/bundle-1-android/old.png"],
    ["foreign-prefix-reference", "system-templates/foreign/old.png"],
  ])("skips all writes for a variant blocked by %s", async (reason, path) => {
    const { fake, deps, run } = setup();
    trackSessions(fake, deps);
    fake.table[1].upload_refs = { unrelated: [{ id: "old", fileName: "old.png", mimeType: "image/png", size: 1, storagePath: path }] };
    const { result } = await run(editUpload, "android", propagation);
    expect(result.skipped).toContainEqual(expect.objectContaining({ platform: "ios", reason }));
    expect(result.appliedRoles).not.toContain("main_background");
    expect(fake.events).toContain("variant-update:android");
    expect(fake.events).not.toContain("variant-update:ios");
    expect(fake.writes.filter(write => write.id === "bundle-1-ios")).toEqual([]);
    expect(fake.events).not.toContain("upload:bundle-1-ios");
  });

  it("discards every uploaded session on pre-CAS conflict without writing", async () => {
    const { fake, deps, run } = setup();
    trackSessions(fake, deps);
    fake.inject.hooks["read:variants"] = () => { fake.table[0].updated_at = stamp(99); };
    await expect(run(editUpload, "android", propagation)).rejects.toBeInstanceOf(RoleAuthorityConflictError);
    expect(fake.events.filter(event => event.startsWith("upload:"))).toEqual(["upload:bundle-1-android", "upload:bundle-1-ios"]);
    expect(fake.events.filter(event => event.startsWith("discard:"))).toEqual(["discard:bundle-1-android", "discard:bundle-1-ios"]);
    expect(fake.events.indexOf("precas")).toBeLessThan(fake.events.indexOf("discard:bundle-1-android"));
    expect(fake.writes).toEqual([]);
  });

  it.each(["error", "conflict"] as const)("discards both sessions when active update fails with %s", async failure => {
    const { fake, deps, run } = setup();
    trackSessions(fake, deps);
    fake.inject.variantUpdate.android = failure;
    await expect(run(editUpload, "android", propagation)).rejects.toBeDefined();
    expect(fake.events.filter(event => event.startsWith("upload:"))).toEqual(["upload:bundle-1-android", "upload:bundle-1-ios"]);
    expect(fake.events.filter(event => event.startsWith("discard:"))).toEqual(["discard:bundle-1-android", "discard:bundle-1-ios"]);
    expect(fake.events).not.toContain("variant-update:ios");
    expect(fake.writes.filter(write => write.table === "system_template_variants")).toEqual([]);
  });

  it("writes baked metadata only for the changed variant", async () => {
    const { fake, deps, run } = setup([androidRow(), iosRow()], { previews: { android: { old: "android" }, ios: { old: "ios" } } });
    trackSessions(fake, deps);
    const previousIos = structuredClone(fake.table[1].preview_metadata);
    const iosStamp = fake.table[1].updated_at;
    await run(draft => { draft.bubble.flipX.bubble_me_1 = true; });
    const writes = fake.writes.filter(write => write.table === "system_template_variants");
    expect(writes).toHaveLength(1);
    expect(writes[0]).toMatchObject({ id: "bundle-1-android", payload: { preview_metadata: { baked: "bundle-1-android" } } });
    expect(fake.events).toContain("bake:bundle-1-android");
    expect(fake.events).not.toContain("bake:bundle-1-ios");
    expect(fake.table[1].preview_metadata).toEqual(previousIos);
    expect(fake.table[1].updated_at).toBe(iosStamp);
  });
  it("uploads and bakes before writes and applies refs with selection", async () => {
    const { fake, deps, run } = setup();
    deps.newRevisionId = () => "revision";
    deps.openStorageSession = id => ({
      uploadPlanned: async uploads => { fake.events.push(`upload:${id}`); expect(uploads[0].toPath).toContain("/revisions/revision/"); return {}; },
      bake: async ({ previous }) => { fake.events.push(`bake:${id}`); return { metadata: previous, stale: false }; },
      discard: async () => { fake.events.push(`discard:${id}`); },
    });
    await run(draft => { draft.uploads.main_background = [{ id: "main_background:upload:1", file: new File(["x"], "x.png") }]; draft.selections.main_background = "main_background:upload:1"; });
    expect(fake.events.findIndex(e => e.startsWith("upload:"))).toBeLessThan(fake.events.indexOf("bundle-update"));
    expect(fake.events.findIndex(e => e.startsWith("bake:"))).toBeLessThan(fake.events.indexOf("bundle-update"));
    const write = fake.writes.find(w => w.table === "system_template_variants")!;
    expect(write.payload).toHaveProperty("upload_refs");
    expect(write.payload).toHaveProperty("candidate_selections");
  });
  it("discards tracked uploads and writes no rows when upload fails", async () => {
    const { fake, deps, run } = setup();
    deps.openStorageSession = () => ({ uploadPlanned: async () => { throw new Error("upload failed"); }, bake: async () => ({ metadata: null, stale: false }), discard: async () => { fake.events.push("discard"); } });
    await expect(run(draft => { draft.uploads.main_background = [{ id: "main_background:upload:1", file: new File(["x"], "x.png") }]; })).rejects.toThrow("upload failed");
    expect(fake.events).toContain("discard");
    expect(fake.writes).toEqual([]);
  });
  it("uses a fresh revision after a failed attempt", async () => {
    const { deps, run } = setup();
    let revision = 0;
    const paths: string[] = [];
    deps.newRevisionId = () => `revision-${++revision}`;
    deps.openStorageSession = () => ({ uploadPlanned: async uploads => { paths.push(uploads[0].toPath); throw new Error("fail"); }, bake: async () => ({ metadata: null, stale: false }), discard: async () => {} });
    const edit = (draft: RoleDraft) => { draft.uploads.main_background = [{ id: "main_background:upload:1", file: new File(["x"], "x.png") }]; };
    await expect(run(edit)).rejects.toThrow("fail");
    await expect(run(edit)).rejects.toThrow("fail");
    expect(paths[0]).toContain("/revisions/revision-1/");
    expect(paths[1]).toContain("/revisions/revision-2/");
  });
  it("rejects unsupported decoration edits before storage and database writes", async () => {
    const { fake, deps, run } = setup();
    const open = vi.fn(deps.openStorageSession); deps.openStorageSession = open;
    await expect(run(draft => { draft.bubble.decorationSources.test = "changed" as never; })).rejects.toMatchObject({ code: "role-authority-unsupported-edit" });
    expect(open).not.toHaveBeenCalled();
    expect(fake.writes).toEqual([]);
  });
  it("calls in the planned order: baseline, pre-CAS, bundle, active, opposite, role draft, cleanup", async () => {
    const { fake, run, recolor } = setup();
    const { result } = await run(recolor("#FFABCDEF"));
    expect(fake.events).toEqual(["read:bundle", "read:variants", "precas", "bundle-update", "variant-update:android", "variant-update:ios", "reread:variants", "role-update", "cleanup:bundle-1-android", "cleanup:bundle-1-ios"]);
    expect(result).toMatchObject({ ok: true, partial: { ok: ["android", "ios"], failed: [] }, roleDraftStale: false, skipped: [] });
    for (const row of fake.table) expect(Object.values(row.colors as Record<string, string>)).toContain("#FFABCDEF");
  });

  it("starts from the opposite platform when it is the active one (active first)", async () => {
    const { fake, run, recolor } = setup();
    await run(recolor("#FFABCDEF"), "ios");
    expect(fake.events.filter((event) => event.startsWith("variant-update"))).toEqual(["variant-update:ios", "variant-update:android"]);
  });

  it("keeps role columns out of the bundle payload and variant payloads to variant columns", async () => {
    const { fake, run, recolor } = setup();
    await run(recolor("#FFABCDEF"));
    const bundleWrite = fake.writes.find((write) => write.table === "system_template_bundles" && !("role_draft" in write.payload))!;
    expect(Object.keys(bundleWrite.payload).some((key) => key.startsWith("role_draft"))).toBe(false);
    for (const write of fake.writes.filter((entry) => entry.table === "system_template_variants")) {
      expect(Object.keys(write.payload).length).toBeGreaterThan(0);
      expect(Object.keys(write.payload).every((key) => variantColumns.has(key))).toBe(true);
    }
    const roleWrite = fake.writes.find((write) => "role_draft" in write.payload)!;
    expect(roleWrite.payload.role_draft_schema).toBe(1);
    expect(Object.values(roleWrite.payload.role_draft_sigs as Record<string, unknown>).every((sig) => typeof sig === "string")).toBe(true);
    expect(fake.events.indexOf("role-update")).toBe(fake.events.length - 3);
  });

  it("writes nothing when another save landed after the baseline read (pre-CAS)", async () => {
    const { fake, run, recolor, cleanup } = setup();
    fake.inject.hooks["read:variants"] = () => { fake.table[0].updated_at = stamp(99); };
    await expect(run(recolor("#FFABCDEF"))).rejects.toBeInstanceOf(RoleAuthorityConflictError);
    expect(writeEvents(fake.events)).toEqual([]);
    expect(fake.writes).toEqual([]);
    expect(cleanup).not.toHaveBeenCalled();
  });

  it("treats a 0-row conditional update as a conflict and does not write the opposite variant", async () => {
    const { fake, run, recolor, cleanup } = setup();
    fake.inject.hooks.precas = () => { fake.table[0].updated_at = stamp(99); };
    await expect(run(recolor("#FFABCDEF"))).rejects.toBeInstanceOf(RoleAuthorityConflictError);
    expect(fake.events).not.toContain("variant-update:ios");
    expect(fake.events).not.toContain("role-update");
    expect(fake.writes.filter((write) => write.table === "system_template_variants")).toEqual([]);
    expect(cleanup).not.toHaveBeenCalled();
  });

  it("reports partial without rollback when the opposite write fails after the active one", async () => {
    const { fake, run, recolor, cleanup } = setup();
    fake.inject.variantUpdate.ios = "error";
    const { result } = await run(recolor("#FFABCDEF"));
    expect(result.ok).toBe(false);
    expect(result.partial).toEqual({ ok: ["android"], failed: [{ platform: "ios", reason: "error", roles: ["main_title_color"] }] });
    expect(fake.events.filter((event) => event.startsWith("cleanup"))).toEqual(["cleanup:bundle-1-android"]);
    expect(cleanup).toHaveBeenCalledTimes(1);
    expect(fake.events).toContain("role-update");
    expect(fake.events.indexOf("role-update")).toBeGreaterThan(fake.events.indexOf("variant-update:ios"));
    // 활성 쪽은 롤백하지 않고, 반대쪽은 그대로다. 정본은 쓰인 행에서 다시 계산된다.
    expect(Object.values(fake.table[0].colors as Record<string, string>)).toContain("#FFABCDEF");
    expect(Object.values(fake.table[1].colors as Record<string, string>)).not.toContain("#FFABCDEF");
    const sigs = fake.bundle.role_draft_sigs as Record<ThemePlatform, string>;
    expect(sigs.android).toBe(await computeVariantSig(fake.table[0]));
    expect(sigs.ios).toBe(await computeVariantSig(fake.table[1]));
  });

  it("reports a conditional-update miss on the opposite variant as cas-conflict", async () => {
    const { fake, run, recolor } = setup();
    fake.inject.variantUpdate.ios = "conflict";
    const { result } = await run(recolor("#FFABCDEF"));
    expect(result.partial).toEqual({ ok: ["android"], failed: [{ platform: "ios", reason: "cas-conflict", roles: ["main_title_color"] }] });
  });

  it("is idempotent on retry: the written variant is not written again", async () => {
    // 알려진 한계: 부분 실패 뒤 정본이 행에서 다시 계산되므로 그 role은 플랫폼별 값으로 갈라진다.
    // 같은 편집으로 재시도해도 반대 플랫폼이 따라오지는 않는다(PR-1 applyEdit 규칙). 반대쪽은 따로 편집해야 한다.
    const { fake, run, recolor } = setup();
    fake.inject.variantUpdate.ios = "error";
    await run(recolor("#FFABCDEF"));
    fake.inject.variantUpdate = {};
    const rowsAfterFirst = structuredClone(fake.table);
    fake.events.length = 0;
    const second = await run(recolor("#FFABCDEF"));
    expect(fake.events.filter((event) => event.startsWith("variant-update"))).toEqual([]);
    expect(fake.table).toEqual(rowsAfterFirst);
    expect(second.result).toMatchObject({ ok: true, partial: { ok: [], failed: [] } });
    expect(second.result.newUpdatedAt).toEqual({ android: rowsAfterFirst[0].updated_at, ios: rowsAfterFirst[1].updated_at });
  });

  it("propagates failed roles on retry without rewriting the active row", async () => {
    const { fake, run, recolor } = setup();
    fake.inject.variantUpdate.ios = "error";
    const first = await run(recolor("#FFABCDEF"));
    const activeStamp = fake.table[0].updated_at;
    fake.inject.variantUpdate = {};
    fake.events.length = 0;
    const second = await run(recolor("#FFABCDEF"), "android", { propagateRoles: first.result.partial.failed[0].roles });
    expect(fake.events.filter((event) => event.startsWith("variant-update"))).toEqual(["variant-update:ios"]);
    expect(fake.table[0].updated_at).toBe(activeStamp);
    expect(fake.table[1].colors).toMatchObject({ "ios-main-text-color": "#FFABCDEF" });
    expect(second.result.partial).toEqual({ ok: ["ios"], failed: [] });
  });

  it("retries a clean save to the same end state as the first (same input, same rows)", async () => {
    const first = setup();
    await first.run(first.recolor("#FFABCDEF"));
    const again = await first.run(first.recolor("#FFABCDEF"));
    expect(again.result.partial).toEqual({ ok: [], failed: [] });
    expect(first.fake.events.filter((event) => event.startsWith("variant-update"))).toHaveLength(2);
  });

  it("does not update a variant whose values did not change", async () => {
    const { fake, run, cleanup } = setup();
    const baselineStamps = fake.table.map((row) => row.updated_at);
    const { result } = await run((draft) => { draft.bubble.flipX.bubble_me_1 = true; });
    expect(fake.events.filter((event) => event.startsWith("variant-update"))).toEqual(["variant-update:android"]);
    expect(result.partial).toEqual({ ok: ["android"], failed: [] });
    expect(result.newUpdatedAt).toEqual({ android: fake.table[0].updated_at, ios: baselineStamps[1] });
    expect(fake.table[1].updated_at).toBe(baselineStamps[1]);
    expect(cleanup).toHaveBeenCalledTimes(1);
  });

  it("saves only the bundle when nothing changed and the stored role draft is fresh", async () => {
    const { fake, run } = setup();
    await fake.seedFresh();
    fake.events.length = 0;
    const { result } = await run(() => undefined);
    expect(fake.events).toEqual(["read:bundle", "read:variants", "precas", "bundle-update"]);
    expect(result).toMatchObject({ ok: true, roleDraftStale: false, skipped: [], partial: { ok: [], failed: [] } });
  });

  it("uses the stored role draft as the baseline when it is fresh", async () => {
    const { fake, run, recolor } = setup();
    await fake.seedFresh();
    await run(recolor("#FFABCDEF"));
    expect(fake.events.filter((event) => event.startsWith("variant-update"))).toEqual(["variant-update:android", "variant-update:ios"]);
  });

  it.each([[androidRow()], [iosRow()], [androidRow(), iosRow()]])("recognizes fresh drafts for existing variants", async (...rows) => {
    const { fake } = setup(rows);
    await fake.seedFresh();
    expect((await getRoleSaveBaseline(fake.client, "bundle-1")).fresh).toBe(true);
    const draft = fake.bundle.role_draft as { ids: Record<string, unknown>; overrides: Record<string, unknown> };
    if (rows.length === 1) {
      delete draft.overrides[rows[0].platform === "android" ? "ios" : "android"];
      expect((await getRoleSaveBaseline(fake.client, "bundle-1")).fresh).toBe(true);
    }
    delete draft.ids[rows[0].platform];
    expect((await getRoleSaveBaseline(fake.client, "bundle-1")).fresh).toBe(false);
  });

  it("does not create the opposite variant for a one-platform bundle and stores a null signature", async () => {
    const { fake, run, recolor } = setup([androidRow()]);
    const { result } = await run(recolor("#FFABCDEF"));
    expect(fake.events.filter((event) => event.startsWith("variant-update"))).toEqual(["variant-update:android"]);
    expect(fake.table).toHaveLength(1);
    expect(result.partial).toEqual({ ok: ["android"], failed: [] });
    expect(result.skipped).toEqual([]);
    expect(fake.bundle.role_draft_sigs).toEqual({ android: await computeVariantSig(fake.table[0]), ios: null });
    expect((fake.bundle.role_draft as { schema: number }).schema).toBe(1);
    expect(Object.keys(result.newUpdatedAt)).toEqual(["android"]);
  });

  it("reports invalid upload ids and writes nothing for them", async () => {
    const { fake, run } = setup();
    const before = structuredClone(fake.table.map((row) => row.upload_refs));
    const { result } = await run((draft) => { draft.uploads.main_background = [{ id: "new-upload", file: new File(["x"], "x.png", { type: "image/png" }) }]; });
    expect(result.skipped.some((entry) => entry.reason === "invalid-upload-id")).toBe(true);
    expect(fake.events.filter((event) => event.startsWith("variant-update"))).toEqual([]);
    expect(fake.table.map((row) => row.upload_refs)).toEqual(before);
  });

  it("runs cleanup per variant with only that variant's own storage", async () => {
    const previews = { android: { cardPreviewPath: "system-templates/bundle-1-android/revisions/r1/card.webp" }, ios: { cardPreviewPath: "system-templates/bundle-1-ios/revisions/r1/card.webp" } };
    const { fake, run, recolor, cleanup } = setup([androidRow(), iosRow()], { previews });
    await run(recolor("#FFABCDEF"));
    const calls = cleanup.mock.calls as unknown as [string, { previewMetadata: { cardPreviewPath: string } }, { previewMetadata: { cardPreviewPath: string } }][];
    expect(calls.map(([id]) => id)).toEqual(["bundle-1-android", "bundle-1-ios"]);
    for (const [id, previous, next] of calls) {
      const prefix = `system-templates/${id}/`;
      expect(previous.previewMetadata.cardPreviewPath.startsWith(prefix)).toBe(true);
      expect(next.previewMetadata.cardPreviewPath.startsWith(prefix)).toBe(true);
    }
    expect(fake.events.filter((event) => event.startsWith("cleanup"))).toHaveLength(2);
  });

  it("exposes a failed role draft refresh as roleDraftStale without failing the save", async () => {
    const { fake, run, recolor } = setup();
    fake.inject.roleUpdateError = true;
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { result } = await run(recolor("#FFABCDEF"));
    warn.mockRestore();
    expect(result).toMatchObject({ ok: true, roleDraftStale: true });
    expect(fake.events.filter((event) => event.startsWith("cleanup"))).toHaveLength(2);
  });

  it("refuses the new path before any write when the active variant or bundle is missing", async () => {
    const missing = setup();
    await expect(missing.run(missing.recolor("#FFABCDEF"), "android", { variantId: "other-variant" })).rejects.toBeInstanceOf(RoleAuthorityUnavailableError);
    expect(writeEvents(missing.fake.events)).toEqual([]);
    const empty = setup([]);
    await expect(getRoleSaveBaseline(empty.fake.client, "bundle-1")).rejects.toBeInstanceOf(RoleAuthorityUnavailableError);
  });
});
