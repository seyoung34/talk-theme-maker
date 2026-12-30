import { it, expect, vi, afterEach } from "vitest";
import {
  mkdtempSync,
  writeFileSync,
  readFileSync,
  rmSync,
  mkdirSync,
  cpSync,
} from "node:fs";
import path from "node:path";
import os from "node:os";
import sharp from "sharp";
import { directory, domain } from "./core.mjs";
import { run } from "./runner.mjs";
import { templateManifest, mapFiles } from "./templateManifest.mjs";
import {
  backup,
  restoreDiff,
  resetDiff,
  execute,
  templateArgs,
  guard,
} from "./templates.mjs";

const id = "11111111-1111-4111-8111-111111111111";
const bundle = {
  id,
  title: "dark",
  status: "draft",
  visibility: "private",
  updated_at: "old",
};
// Real slot ids: reset rejects anything else.
const x = "android-bubble-me-1",
  y = "android-bubble-me-2";
const variant = {
  platform: "android",
  bundle_id: id,
  id: "v",
  updated_at: "now",
  colors: { x: "#111111" },
  upload_refs: { [x]: [{ fileName: "a" }], [y]: [] },
  candidate_selections: { [x]: "1", [y]: "2" },
  bubble_edits: { markers: { [x]: 1, [y]: 2 }, geometry: { [x]: 1 } },
};
const current = { bundle, variants: [variant] };
let root;
function temp() {
  return (root ??= mkdtempSync(path.join(os.tmpdir(), "template-cli-")));
}
async function manifestFixture() {
  const manifest = JSON.parse(
    readFileSync(path.join(directory, "manifests/basic-dark.json")),
  );
  // --only still reads both platforms to merge shared roles. Never retain the
  // operator's local asset directories from the sample manifest in a test.
  for (const [platform, name] of [
    ["android", "icon.png"],
    ["ios", "commonIcoTheme.png"],
  ]) {
    const dir = path.join(temp(), platform);
    mkdirSync(dir);
    manifest.platforms[platform].dir = dir;
    await sharp({
      create: { width: 8, height: 8, channels: 4, background: "white" },
    })
      .png()
      .toFile(path.join(dir, name));
  }
  return manifest;
}
afterEach(() => {
  vi.unstubAllEnvs();
  if (root) rmSync(root, { recursive: true, force: true });
  root = undefined;
});
it("maps both splash orientations and prefers Android nine patches", () => {
  const file = "theme_chatroom_bubble_me_01_image";
  const map = mapFiles("android", [
    "theme_splash_image.png",
    "theme_splash_landscape_image.png",
    "launcher/ic_launcher.png",
    file + ".png",
    file + ".9.png",
  ]);
  expect([...map.keys()].map((s) => s.role)).toEqual([
    "splash",
    "splash_landscape",
    "launcher_icon",
    "bubble_me_1",
  ]);
  expect([...map.values()].at(-1)).toBe(file + ".9.png");
  expect(() => mapFiles("ios", ["unknown.png"])).toThrow("unmapped");
});
it("checks names, all colors, and marker borders before planning a private draft", async () => {
  const m = await manifestFixture();
  const file = path.join(temp(), "m.json");
  m.platforms.android.dir = path.join(temp(), "assets");
  const { mkdirSync } = await import("node:fs");
  mkdirSync(m.platforms.android.dir);
  const image = path.join(
    m.platforms.android.dir,
    "theme_chatroom_bubble_me_01_image.9.png",
  );
  await sharp({
    create: { width: 8, height: 8, channels: 4, background: "white" },
  })
    .png()
    .toFile(image);
  function load(changes = {}) {
    writeFileSync(file, JSON.stringify({ ...m, ...changes }));
    return templateManifest(file, "android");
  }
  await expect(load({ title: "가".repeat(26) })).rejects.toThrow("25");
  await expect(load({ colors: {} })).rejects.toThrow("color");
  await expect(load()).rejects.toThrow("nine-patch");
  const { renameSync } = await import("node:fs");
  renameSync(image, path.join(m.platforms.android.dir, "icon.png"));
  const input = await load({ status: "published", visibility: "public" });
  const plan = await execute(templateArgs(["template", "upsert", file]), input);
  expect(plan.results[0].plan).toMatchObject({
    status: "draft",
    visibility: "private",
  });
  expect(Object.keys(input.variants[0].colors)).toHaveLength(44);
});
it("rejects ambiguous titles and protects published edits", async () => {
  const o = templateArgs(["template", "upsert", "x", "--apply"]);
  await expect(
    execute(o, { title: "dark" }, async () => [current, current]),
  ).rejects.toThrow("--bundle");
  const published = { ...bundle, status: "published" };
  expect(() => guard(published, o)).toThrow("--allow-published");
  expect(() =>
    guard(published, { ...o, "allow-published": true }),
  ).not.toThrow();
  expect(() =>
    templateArgs(["template", "regenerate", "a", "--all"]),
  ).toThrow();
  expect(() =>
    templateArgs([
      "template",
      "publish",
      "dark",
      "--status",
      "published",
      "--visibility",
      "public",
    ]),
  ).toThrow();
});
it("resets only named slots and restores metadata using current CAS versions", () => {
  const { patch } = resetDiff(variant, [x]);
  expect(patch).toEqual({
    upload_refs: { [y]: [] },
    candidate_selections: { [y]: "2" },
    bubble_edits: { markers: { [y]: 2 }, geometry: {} },
  });
  const saved = JSON.parse(readFileSync(backup("local", current, temp())));
  const after = {
    bundle,
    variants: [{ ...variant, ...patch, updated_at: "later" }],
  };
  expect(resetDiff(after.variants[0], [x]).patch).toEqual({});
  expect(restoreDiff(after, saved, "local")).toEqual([
    {
      kind: "variant",
      id: "v",
      updated_at: "later",
      patch: {
        upload_refs: variant.upload_refs,
        candidate_selections: variant.candidate_selections,
        bubble_edits: variant.bubble_edits,
      },
    },
  ]);
  expect(() => restoreDiff(after, saved, "other")).toThrow("mismatch");
});
it("creates distinct backups when multiple writes start in the same millisecond", () => {
  vi.spyOn(Date, "now").mockReturnValue(1234);
  try {
    const root = temp();
    const first = backup("local", current, root);
    const second = backup("local", current, root);
    expect(second).not.toBe(first);
  } finally {
    vi.restoreAllMocks();
  }
});
it("backs up before CAS, refreshes previews and rebuilds roles only on apply", async () => {
  vi.stubEnv("LOCALAPPDATA", temp());
  const calls = [];
  const call = async (method, arg) => {
    calls.push(method);
    if (method === "templates") return [current];
    if (method === "snapshot") return current;
    if (method === "compareUpdate") expect(arg.updated_at).toBe("now");
  };
  const args = ["template", "reset", "dark", "--slots", x];
  await execute(templateArgs(args), null, call, "local");
  expect(calls).toEqual(["templates"]);
  const result = await execute(
    templateArgs([...args, "--apply"]),
    null,
    call,
    "local",
    { record: vi.fn() },
  );
  expect(JSON.parse(readFileSync(result.results[0].backup)).variants).toEqual([
    variant,
  ]);
  expect(calls.slice(1)).toEqual([
    "templates",
    "snapshot",
    "compareUpdate",
    "regenerate",
    "rebuild",
  ]);
});
it.each(["pw*", "*"])(
  "deletes DEBUG=%s before importing Playwright",
  async (debug) => {
    vi.stubEnv("DEBUG", debug);
    let atImport = "pending";
    vi.doMock("@playwright/test", () => {
      atImport = process.env.DEBUG;
      return {
        chromium: {
          launch() {
            throw Error("stop");
          },
        },
      };
    });
    try {
      await expect(run({})).rejects.toThrow("stop");
      expect(atImport).toBeUndefined();
    } finally {
      vi.doUnmock("@playwright/test");
    }
  },
);
it("creates a private draft, retries missing previews on both platforms and never publishes", async () => {
  const rows = [variant, { ...variant, id: "v2", platform: "ios" }].map(
    (row) => ({ ...row, preview_metadata: {} }),
  );
  const calls = [];
  const call = async (method, arg) => {
    calls.push(method);
    if (method === "templates") return [];
    if (method === "createTemplate") {
      expect(arg).toEqual({ title: "dark", tags: [] });
      return id;
    }
    if (method === "snapshot") return { bundle, variants: rows };
    if (method === "regenerate")
      rows.find((r) => r.id === arg).preview_metadata = { ready: true };
  };
  const o = templateArgs([
    "template",
    "upsert",
    "m",
    "--apply",
    "--only",
    "android",
  ]);
  const input = {
    title: "dark",
    tags: [],
    status: "published",
    visibility: "public",
    variants: [{ platform: "android", files: [], colors: {}, bubbleEdits: {} }],
  };
  const result = await execute(o, input, call, "local", { record: vi.fn() });
  expect(result.results[0].plan.status).toBe("draft");
  expect(calls.filter((m) => m === "regenerate")).toHaveLength(2);
  expect(calls.filter((m) => m === "saveTemplate")).toHaveLength(1);
  expect(calls).not.toContain("publishTemplate");
});

async function healthy(extra = {}) {
  const variants = ["android", "ios"].map((platform) => ({
    id: platform,
    platform,
    bundle_id: id,
    updated_at: "now",
    colors: {},
    bubble_edits: {},
    candidate_selections: {},
    upload_refs: {},
    preview_metadata: { ready: true },
  }));
  const sigs = {};
  for (const row of variants)
    sigs[row.platform] = await domain.computeVariantSig(row);
  return {
    bundle: {
      ...bundle,
      tags: ["default"],
      role_draft: {},
      role_draft_schema: 1,
      role_draft_sigs: sigs,
      ...extra,
    },
    variants,
  };
}
async function applied(args, input, state) {
  vi.stubEnv("LOCALAPPDATA", temp());
  const calls = [];
  const call = async (method) => {
    calls.push(method);
    if (method === "templates") return [state];
    if (method === "snapshot") return state;
  };
  const report = await execute(
    templateArgs([...args, "--apply"]),
    input,
    call,
    "local",
    { record: vi.fn() },
  );
  expect(report.results[0].error).toBeUndefined();
  return calls.filter((m) => !["templates", "snapshot"].includes(m));
}
it("recovers role drafts and previews when a reset is rerun with nothing to remove", async () => {
  const args = ["template", "reset", "dark", "--slots", x];
  expect(await applied(args, null, await healthy())).toEqual([]);
  const stale = await healthy({
    role_draft_sigs: { android: "old", ios: "old" },
  });
  expect(await applied(args, null, stale)).toEqual([
    "regenerate",
    "regenerate",
    "rebuild",
  ]);
  const empty = await healthy();
  empty.variants[1].preview_metadata = {};
  expect(await applied(args, null, empty)).toEqual(["regenerate", "rebuild"]);
});
it("skips an unchanged upsert only while the role draft is fresh, keeping omitted tags", async () => {
  const args = ["template", "upsert", "m"];
  const input = {
    title: "dark",
    variants: ["android", "ios"].map((platform) => ({
      platform,
      files: [],
      colors: {},
      bubbleEdits: {},
    })),
  };
  expect(await applied(args, input, await healthy())).toEqual([]);
  const stale = await healthy({
    role_draft_sigs: { android: "old", ios: "old" },
  });
  expect(await applied(args, input, stale)).toEqual(["rebuild"]);
});
it("rejects unknown and color slots before touching anything", () => {
  const color = domain
    .getThemeSlots("android")
    .find((s) => s.kind === "color").id;
  for (const slots of [x + ",android-bubble-me-9", color, x + ","])
    expect(() =>
      templateArgs(["template", "reset", "dark", "--slots", slots]),
    ).toThrow("unknown or color slot");
});
it("continues after a failed item and reports each backup, error and the run id", async () => {
  vi.stubEnv("LOCALAPPDATA", temp());
  const rows = [id, "22222222-2222-4222-8222-222222222222"].map((key) => ({
    bundle: { ...bundle, id: key },
    variants: [{ ...variant, id: key, bundle_id: key }],
  }));
  const call = async (method, arg) => {
    if (method === "templates") return rows;
    if (method === "snapshot") return rows.find((r) => r.bundle.id === arg);
    if (method === "regenerate" && arg === id) throw Error("secret url");
  };
  const record = vi.fn();
  const report = await execute(
    templateArgs(["template", "regenerate", "--all", "--apply"]),
    null,
    call,
    "local",
    { runId: "run-1", record },
  );
  expect(report.runId).toBe("run-1");
  expect(report.results.map((r) => r.error)).toEqual([
    "template operation failed",
    undefined,
  ]);
  for (const result of report.results)
    expect(JSON.parse(readFileSync(result.backup)).bundle.id).toBe(result.id);
  expect(record).toHaveBeenCalledWith({
    id,
    backup: report.results[0].backup,
    error: "template operation failed",
    done: false,
  });
});
it("does not restore sort_order", () => {
  expect(
    restoreDiff(
      { bundle: { ...bundle, sort_order: 2 }, variants: [] },
      { version: 1, ref: "local", bundle: { ...bundle, sort_order: 1 }, variants: [] },
      "local",
    ),
  ).toEqual([]);
});
it("keeps omitted tags undefined and rejects unknown color or platform keys", async () => {
  const m = await manifestFixture();
  const { mkdirSync } = await import("node:fs");
  const file = path.join(temp(), "m.json");
  m.platforms.android.dir = path.join(temp(), "assets");
  mkdirSync(m.platforms.android.dir);
  await sharp({
    create: { width: 8, height: 8, channels: 4, background: "white" },
  })
    .png()
    .toFile(path.join(m.platforms.android.dir, "icon.png"));
  function load(changes = {}) {
    writeFileSync(file, JSON.stringify({ ...m, tags: undefined, ...changes }));
    return templateManifest(file, "android");
  }
  expect((await load()).tags).toBeUndefined();
  const role = Object.keys(m.colors)[0];
  await expect(
    load({ colors: { ...m.colors, typo: { android: "#000000" } } }),
  ).rejects.toThrow("unknown color role");
  await expect(
    load({
      colors: { ...m.colors, [role]: { ...m.colors[role], andriod: "#000000" } },
    }),
  ).rejects.toThrow("unknown color platform");
  await expect(
    load({ platforms: { ...m.platforms, andriod: {} } }),
  ).rejects.toThrow("unknown platform");
});
it("uploads shared roles as one file so both variants open without differences", async () => {
  const m = JSON.parse(
    readFileSync(path.join(directory, "manifests/basic-dark.json")),
  );
  for (const platform of ["android", "ios"]) {
    m.platforms[platform].dir = path.join(temp(), platform);
    cpSync(
      path.join(directory, "../../public/template-assets/basic", platform),
      m.platforms[platform].dir,
      { recursive: true },
    );
  }
  const file = path.join(temp(), "m.json");
  writeFileSync(file, JSON.stringify(m));
  const input = await templateManifest(file);
  const [android, ios] = input.variants;
  expect(android.files.some((f) => f.slot.startsWith("android-launcher-"))).toBe(false);
  const icon = android.files.find((f) => f.slot === "android-common-theme-icon");
  expect(icon?.sha).toEqual(ios.files.find((f) => f.slot === "ios-common-theme-icon").sha);
  expect(android.files.filter((f) => f.name.endsWith(".9.png"))).toEqual([]);
  for (const role of ["me_1", "me_2", "you_1", "you_2"]) {
    const [a, i] = ["android", "ios"].map((p) => p + "-bubble-" + role.replace("_", "-"));
    const pick = (v, slot) => v.files.find((f) => f.slot === slot);
    expect(pick(android, a).name).toBe(pick(ios, i).name);
    expect(pick(android, a).sha).toBe(pick(ios, i).sha);
    expect(ios.bubbleEdits.geometry[i]).toEqual(android.bubbleEdits.geometry[a]);
    expect(ios.bubbleEdits.markers[i]).toEqual(android.bubbleEdits.markers[a]);
  }
  const report = await execute(templateArgs(["template", "upsert", file]), input);
  expect(report.results[0].plan.roleMerge).toEqual({
    different: [],
    needsResize: [],
  });
  // --only로 한쪽만 다시 저장해도 같은 파일명·값이어야 한다.
  expect((await templateManifest(file, "ios")).variants).toEqual([ios]);
});
it("reset also clears slots that reuse a removed upload", () => {
  const me = "android-bubble-me-1",
    you = "android-bubble-you-1";
  const upload = me + ":upload:1";
  const row = {
    platform: "android",
    upload_refs: { [me]: [{ id: upload }] },
    candidate_selections: { [me]: upload, [you]: upload },
    bubble_edits: {
      flipX: { [you]: true },
      geometry: { [me]: 1, [you]: 1 },
    },
  };
  const cleared = {
    candidate_selections: {},
    bubble_edits: { flipX: {}, geometry: {} },
  };
  expect(resetDiff(row, [me]).patch).toMatchObject(cleared);
  // 원본만 이미 지워진 상태에서 다시 실행해도 정리한다.
  const dangling = {
    ...row,
    upload_refs: {},
    candidate_selections: { [you]: upload },
  };
  expect(resetDiff(dangling, [me]).patch).toMatchObject(cleared);
  expect(resetDiff(row, [you]).patch.upload_refs).toBeUndefined();
});
it("keeps each platform's bubble art and coordinates when sizes differ", async () => {
  const m = JSON.parse(
    readFileSync(path.join(directory, "manifests/basic-dark.json")),
  );
  const { mkdirSync } = await import("node:fs");
  const draw = (platform, name, size) =>
    sharp({
      create: {
        width: size,
        height: size,
        channels: 4,
        background: "white",
      },
    })
      .png()
      .toFile(path.join(m.platforms[platform].dir, name));
  for (const platform of ["android", "ios"]) {
    m.platforms[platform].dir = path.join(temp(), platform);
    mkdirSync(m.platforms[platform].dir);
  }
  const me = "android-bubble-me-1";
  const range = { start: 5, end: 10 };
  m.platforms.android.markers = {
    [me]: { top: range, bottom: range, left: range, right: range },
  };
  await draw("android", "theme_chatroom_bubble_me_01_image.png", 20);
  await draw("ios", "chatroomBubbleSend01.png", 30);
  await draw("android", "icon.png", 20);
  await draw("ios", "commonIcoTheme.png", 30);
  const file = path.join(temp(), "m.json");
  writeFileSync(file, JSON.stringify(m));
  const [android, ios] = (await templateManifest(file)).variants;
  const pick = (v, part) => v.files.find((f) => f.slot.includes(part));
  const width = (f) => Buffer.from(f.base64, "base64").readUInt32BE(16);
  expect(width(pick(android, "bubble"))).toBe(20);
  expect(width(pick(ios, "bubble"))).toBe(30);
  expect(android.bubbleEdits.markers[me].top).toEqual(range);
  expect(ios.bubbleEdits.geometry).toEqual({});
  expect(ios.bubbleEdits.markers).toEqual({});
  // 말풍선이 아닌 역할은 여전히 큰 쪽 한 장을 함께 쓴다.
  expect(width(pick(android, "theme-icon"))).toBe(30);
  expect(pick(android, "theme-icon").sha).toBe(pick(ios, "theme-icon").sha);
});
it("reset keeps another slot's own upload, bubble edits and body style", () => {
  const me = "android-bubble-me-1",
    you1 = "android-bubble-you-1",
    you2 = "android-bubble-you-2";
  const shared = me + ":upload:1",
    own = you2 + ":upload:2";
  const { patch } = resetDiff(
    {
      platform: "android",
      upload_refs: { [me]: [{ id: shared }], [you2]: [{ id: own }] },
      candidate_selections: { [me]: shared, [you1]: shared, [you2]: own },
      bubble_edits: {
        flipX: { [you1]: true, [you2]: true },
        geometry: { [you1]: 1, [you2]: 2 },
        bodyStyle: { bubble_you_1: "a", bubble_you_2: "b" },
      },
    },
    [me],
  );
  expect(patch).toEqual({
    upload_refs: { [you2]: [{ id: own }] },
    candidate_selections: { [you2]: own },
    bubble_edits: {
      flipX: { [you2]: true },
      geometry: { [you2]: 2 },
      bodyStyle: { bubble_you_2: "b" },
    },
  });
});
