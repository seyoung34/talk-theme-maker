import { createHash } from "node:crypto";
import { readFileSync, statSync } from "node:fs";
import path from "node:path";
import { isDeepStrictEqual, parseArgs } from "node:util";
import { buildSync } from "esbuild";
import sharp from "sharp";
import { projectRoot } from "../envFile.mjs";

export const directory = path.join(projectRoot, "scripts/admin-cli");
const bundle = buildSync({
  entryPoints: [path.join(directory, "harness/domain.ts")],
  bundle: true,
  write: false,
  platform: "node",
  format: "esm",
});
export const domain = await import(
  "data:text/javascript;base64," +
    Buffer.from(bundle.outputFiles[0].contents).toString("base64")
);
const kinds = [
  "bubble",
  "icon",
  "profile",
  "passcode",
  "launcher",
  "background",
];
const slots = ["android", "ios"].flatMap((platform) =>
  JSON.parse(
    readFileSync(
      path.join(projectRoot, "lib/theme/manifest/" + platform + ".slots.json"),
      "utf8",
    ),
  ),
);
const keyPattern = /^[\w.-]{1,128}$/;
export function check(ok, message = "invalid input", code = 1) {
  if (!ok) throw Object.assign(new Error(message), { cliCode: code });
}
export function args(argv) {
  const flag = { type: "boolean" },
    value = { type: "string" };
  const {
    values: v,
    positionals: p,
    tokens,
  } = parseArgs({
    args: argv,
    allowPositionals: true,
    tokens: true,
    options: {
      apply: flag,
      hidden: flag,
      public: flag,
      "dry-run": flag,
      json: flag,
      "confirm-prod": value,
      only: value,
      resume: value,
      kind: value,
    },
  });
  const used = tokens.filter((t) => t.kind === "option").map((t) => t.name);
  check(new Set(used).size === used.length);
  const command = p[0] === "asset" ? p[1] : p[0] === "whoami" ? "whoami" : "";
  const write = ["import", "republish", "visibility"].includes(command);
  check(write || command === "list" || command === "whoami");
  check(p.length === (write ? 3 : command === "list" ? 2 : 1));
  check(!(v.apply && v["dry-run"]) && (!v.apply || write));
  check(v.kind === undefined || (command === "list" && kinds.includes(v.kind)));
  check(
    v.only === undefined ||
      (command === "import" &&
        v.only.split(",").every((k) => keyPattern.test(k))),
  );
  check(v.resume === undefined || (v.apply && /^\d{13}$/.test(v.resume)));
  check(
    v["confirm-prod"] === undefined ||
      (v.apply && /^[a-z0-9]+$/.test(v["confirm-prod"])),
  );
  if (command === "visibility") {
    check(!!v.hidden !== !!v.public, "choose --hidden or --public");
    const ids = p[2].toLowerCase().split(",");
    check(ids.every(id => /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id)));
    check(new Set(ids).size === ids.length, "duplicate asset ID");
    return { ...v, command, ids, apply: !!v.apply };
  }
  check(!v.hidden && !v.public);
  if (command === "republish") check(keyPattern.test(p[2]));
  return { ...v, command, input: p[2], apply: !!v.apply };
}
export function target(url, options) {
  const remote = /^https:\/\/([a-z0-9]{20})\.supabase\.co\/?$/.exec(url);
  const ref = remote?.[1] ?? "local";
  check(remote || url === "http://127.0.0.1:54321", "invalid target", 3);
  check(
    !options.apply ||
      options["confirm-prod"] === ref ||
      (!remote && !options["confirm-prod"]),
    "target confirmation required",
    3,
  );
  return {
    ref,
    origin: remote ? "https://talktheme.shop" : "http://127.0.0.1:3000",
  };
}
export function uuid(key) {
  // RFC 9562 URL namespace, stable even when the source directory moves.
  const hash = createHash("sha1")
    .update(Buffer.from("6ba7b8119dad11d180b400c04fd430c8", "hex"))
    .update("https://talktheme.shop/admin/assets/" + key)
    .digest();
  hash[6] = (hash[6] & 15) | 80;
  hash[8] = (hash[8] & 63) | 128;
  return hash
    .subarray(0, 16)
    .toString("hex")
    .replace(/^(.{8})(.{4})(.{4})(.{4})/, "$1-$2-$3-$4-");
}
export const digest = (data) => createHash("sha256").update(data).digest("hex");
export function bubble({ markers, insets, stretch, geometry }, width, height) {
  for (const side of ["top", "left", "bottom", "right"]) {
    const range = markers?.[side];
    check(
      Number.isInteger(range?.start) &&
        Number.isInteger(range.end) &&
        range.start >= 1 &&
        range.end > range.start &&
        range.end <= (["top", "bottom"].includes(side) ? width : height) + 1,
      "invalid markers",
    );
    check(
      Number.isInteger(insets?.[side]) && insets[side] >= 0,
      "invalid insets",
    );
  }
  check(
    insets.left + insets.right < width && insets.top + insets.bottom < height,
    "invalid content area",
  );
  check(
    Number.isInteger(stretch?.x) &&
      Number.isInteger(stretch.y) &&
      stretch.x >= 0 &&
      stretch.x < width &&
      stretch.y >= 0 &&
      stretch.y < height,
    "invalid stretch",
  );
  if (geometry !== undefined) {
    check(geometry && Object.keys(geometry).length, "empty geometry");
    for (const [platform, value] of Object.entries(geometry)) {
      const parsed = domain.parseBubbleGeometry(value);
      check(
        ["android", "ios"].includes(platform) &&
          parsed &&
          isDeepStrictEqual(
            domain.normalizeBubbleGeometry(parsed, width, height),
            value,
          ),
        "invalid geometry",
      );
    }
  }
  return domain.bubbleAdjustmentToSpec({ markers, insets, stretch }, geometry);
}
export async function manifest(file, only) {
  const { assets } = JSON.parse(readFileSync(file, "utf8"));
  check(Array.isArray(assets) && assets.length);
  const seen = new Set(),
    items = [];
  for (const a of assets) {
    check(
      typeof a.key === "string" && keyPattern.test(a.key) && !seen.has(a.key),
      "invalid or duplicate key",
    );
    seen.add(a.key);
    if (only && !only.split(",").includes(a.key)) continue;
    check(
      a.platform === "all" &&
        kinds.includes(a.asset_kind) &&
        slots.some(
          (slot) =>
            slot.role === a.role &&
            slot.kind !== "color" &&
            domain.inferAdminAssetKind(slot) === a.asset_kind,
        ),
      "invalid role",
    );
    check(
      typeof a.title === "string" &&
        a.title.trim() &&
        a.title.trim().length <= 100,
      "invalid title",
    );
    check(a.enabled === undefined || typeof a.enabled === "boolean", "invalid enabled");
    const source = path.resolve(path.dirname(file), a.file);
    check(
      /\.png$/i.test(source) &&
        !/\.9\.png$/i.test(source) &&
        statSync(source).size <= 20 * 1024 ** 2,
      "expected plain PNG up to 20 MiB",
    );
    const bytes = readFileSync(source);
    check(
      bytes.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex")),
      "invalid PNG",
    );
    const image = sharp(bytes, { failOn: "warning" });
    const { width, height } = await image.metadata();
    await image.stats();
    const id = uuid(a.key);
    const input = {
      id,
      slotRole: a.role,
      platform: a.platform,
      assetKind: a.asset_kind,
      ...(a.enabled === undefined ? {} : { enabled: a.enabled }),
      title: a.title,
      tags: [],
      fileName: path.basename(source),
      mimeType: "image/png",
      analysis: { width, height },
      targets: [
        {
          targetKind: "asset_kind",
          platform: "all",
          enabled: true,
          priority: 0,
        },
      ],
      ...(a.asset_kind === "bubble"
        ? { bubbleSpec: bubble(a, width, height) }
        : {}),
    };
    const payload = domain.createAdminAssetPersistencePayload(input, id, "");
    items.push({ key: a.key, id, input, payload, source, sha: digest(bytes) });
  }
  check(
    !only || only.split(",").every((k) => seen.has(k)),
    "unknown selection",
  );
  return items;
}
// Resolve after the remote read so the journal fingerprint stays tied to the manifest.
export function resolveImportVisibility(item, current) {
  if (!current || item.input.enabled !== undefined) return item;
  const { enabled } = current.row;
  check(typeof enabled === "boolean", "missing asset visibility");
  return {
    ...item,
    input: { ...item.input, enabled },
    payload: { ...item.payload, asset: { ...item.payload.asset, enabled } },
  };
}

export function plan(item, current, resume = false) {
  if (!current) return "create";
  const { asset, targets, bubbleSpec } = item.payload;
  const { storage_path, asset_object_id, created_by, ...expected } = asset;
  const matches = (row, values) =>
    Object.entries(values).every(([k, v]) => isDeepStrictEqual(row[k], v));
  const row = current.row;
  const unchanged =
    current.sha === item.sha &&
    matches(row, expected) &&
    isDeepStrictEqual(row.admin_asset_targets, targets) &&
    isDeepStrictEqual(
      row.admin_asset_bubble_specs,
      bubbleSpec ? [bubbleSpec] : [],
    );
  if (!unchanged) return "update";
  return resume || !row.asset_object_id ? "republish" : "skip";
}

export function publicationError(pub, ref) {
  if (pub.status === "disabled" && ref !== "local")
    return "catalog publishing disabled";
  if (pub.status === "skipped")
    return `catalog publishing skipped: ${pub.reason || "unknown"}`;
  if (pub.postCommitError || pub.previewsSkipped)
    return "incomplete publication or post-commit read";
}

export async function visibility(item, apply, call, journal) {
  const { id, input } = item;
  const current = await call("readVisibility", id);
  check(current && typeof current.enabled === "boolean", "asset not found");
  const result = {
    id, title: current.title, before: current.enabled, after: input.enabled,
    action: current.enabled === input.enabled ? "skip" : "update",
  };
  if (apply && result.action === "update") {
    journal.backup(id, current);
    journal.record({ ...result, stage: "before-write" });
    await call("writeVisibility", { id, enabled: input.enabled });
  }
  return result;
}
