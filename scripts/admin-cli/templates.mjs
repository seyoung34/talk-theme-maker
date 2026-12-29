import { parseArgs, isDeepStrictEqual as equal } from "node:util";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import os from "node:os";
import path from "node:path";
import { check, uuid, domain } from "./core.mjs";
import { templateManifest } from "./templateManifest.mjs";
import { preparePatch, executePatch } from "./patch.mjs";

const idPattern = /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i;
export function templateArgs(argv) {
  const command = argv[0] === "restore" ? "restore" : argv[1];
  const flag = { type: "boolean" },
    value = { type: "string" };
  const commands = new Map(
    Object.entries({
      list: {},
      show: {},
      preview: { file: value, out: value },
      patch: { file: value, role: value, image: value, color: value, platform: value, preview: value, plan: value },
      upsert: { bundle: value, only: value },
      reset: { slots: value },
      publish: { status: value, visibility: value },
      regenerate: { all: flag },
      restore: {},
    }),
  );
  check(commands.has(command), "unknown template command");
  const write = !["list", "show", "preview"].includes(command);
  const {
    values: v,
    positionals: targets,
    tokens,
  } = parseArgs({
    args: argv.slice(command === "restore" ? 1 : 2),
    allowPositionals: true,
    tokens: true,
    options: {
      json: flag,
      ...(write && { apply: flag, "dry-run": flag, "confirm-prod": value }),
      ...(write && command !== "publish" && { "allow-published": flag }),
      ...commands.get(command),
    },
  });
  const keys = tokens.filter((t) => t.kind === "option").map((t) => t.name);
  check(new Set(keys).size === keys.length && !(v.apply && v["dry-run"]));
  check(
    v["confirm-prod"] === undefined ||
      (v.apply && /^[a-z0-9]+$/.test(v["confirm-prod"])),
  );
  check(
    command === "regenerate"
      ? v.all
        ? !targets.length
        : targets.length > 0
      : targets.length === (command === "list" ? 0 : 1),
  );
  check(
    targets.every((t) => t.trim()) && new Set(targets).size === targets.length,
  );
  if (command === "publish")
    check(
      idPattern.test(targets[0]) &&
        ["published", "draft"].includes(v.status) &&
        ["private", "public"].includes(v.visibility),
      "invalid publication",
    );
  if (command === "reset") {
    check(v.slots, "--slots required");
    const valid = new Set(["android","ios"].flatMap(p=>domain.getThemeSlots(p).filter(s=>s.kind!=="color").map(s=>s.id)));
    for(const slot of v.slots.split(","))check(valid.has(slot),"unknown or color slot: "+slot)
  }
  check(v.only === undefined || ["android", "ios"].includes(v.only));
  check(v.bundle === undefined || idPattern.test(v.bundle));
  if (command === "preview") check(v.out?.trim(), "--out required");
  if (command === "patch") {
    check(!v.apply || /^[a-f0-9]{64}$/.test(v.plan), "--plan required");
    check(!v.file || !["role","image","color","platform"].some(k => k in v), "mixed patch arguments");
  }
  return { ...v, command, targets, apply: !!v.apply };
}
export async function prepare(o) {
  if (["patch", "preview"].includes(o.command)) return preparePatch(o);
  if (o.command === "upsert") return templateManifest(o.targets[0], o.only);
  if (o.command === "restore")
    return JSON.parse(readFileSync(o.targets[0], "utf8"));
}
const keys = (x) => Object.keys(x ?? {});
function slots(row) {
  return {
    upload_refs: keys(row.upload_refs),
    colors: keys(row.colors),
    candidate_selections: keys(row.candidate_selections),
    bubble_edits: [
      ...new Set(Object.values(row.bubble_edits ?? {}).flatMap(keys)),
    ],
  };
}
function summary({ bundle: b, variants }, detail = false) {
  const { id, title, status, visibility, sort_order, tags } = b;
  return {
    id,
    title,
    status,
    visibility,
    sort_order,
    is_default: b.is_default ?? !!tags?.includes("default"),
    ...(detail && {
      tags,
      description: b.description,
      pricing_type: b.pricing_type,
      updated_at: b.updated_at,
    }),
    variants: variants.map((row) => {
      const maps = slots(row);
      return {
        id: row.id,
        platform: row.platform,
        overrides: new Set(Object.values(maps).flat()).size,
        ...(detail && maps),
      };
    }),
  };
}
export function resetDiff(row, ids) {
  const patch = {},
    removed = {};
  // "같은 말풍선 적용"은 원본 슬롯의 업로드를 가리키기만 한다. 원본을 지우면 그 슬롯의 선택과
  // 반전·좌표도 함께 지워야 기본 이미지에 남은 반전이 적용되지 않는다.
  const gone = ids.flatMap((s) => (row.upload_refs?.[s] ?? []).map((r) => r.id));
  const dependents = keys(row.candidate_selections).filter((slot) => {
    const picked = row.candidate_selections[slot];
    return (
      !ids.includes(slot) &&
      !row.upload_refs?.[slot]?.some((r) => r.id === picked) &&
      (gone.includes(picked) ||
        ids.some(
          (s) =>
            String(picked).startsWith(s + ":") &&
            String(picked) !== s + ":base",
        ))
    );
  });
  const targets = [...ids, ...dependents];
  const roles = domain
    .getThemeSlots(row.platform)
    .filter((s) => targets.includes(s.id))
    .map((s) => s.role);
  function omit(map, key) {
    const matches = keys(map).filter(
      (s) =>
        (key === "upload_refs" ? ids : targets).includes(s) ||
        (key === "bubble_edits.bodyStyle" && roles.includes(s)),
    );
    if (!matches.length) return map;
    removed[key] = matches;
    return Object.fromEntries(
      Object.entries(map).filter(([s]) => !matches.includes(s)),
    );
  }
  for (const key of ["upload_refs", "candidate_selections"]) {
    const next = omit(row[key], key);
    if (next !== row[key]) patch[key] = next;
  }
  for (const [key, map] of Object.entries(row.bubble_edits ?? {})) {
    const next = omit(map, "bubble_edits." + key);
    if (next !== map)
      (patch.bubble_edits ??= { ...row.bubble_edits })[key] = next;
  }
  return { patch, removed };
}
export function backup(
  ref,
  current,
  root = process.env.LOCALAPPDATA || path.join(os.homedir(), ".local", "state"),
) {
  const dir = path.join(root, "talktheme-admin", "backups");
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  check(idPattern.test(current.bundle.id));
  const dest = path.join(
    dir,
    Date.now() + "-" + randomUUID() + "-" + current.bundle.id + ".json",
  );
  writeFileSync(dest, JSON.stringify({ version: 1, ref, ...current }), {
    flag: "wx",
    mode: 0o600,
  });
  return dest;
}
export function restoreDiff(current, input, ref) {
  check(
    input.version === 1 &&
      input.ref === ref &&
      current.bundle.id === input.bundle.id &&
      current.variants.length === input.variants.length,
    "backup mismatch",
  );
  function diff(kind, row, old, fields) {
    const patch = {};
    for (const k of fields) {
      check(
        Object.hasOwn(old, k) === Object.hasOwn(row, k),
        "backup schema mismatch: " + k,
      );
      if (!equal(old[k], row[k])) patch[k] = old[k];
    }
    return { kind, id: row.id, updated_at: row.updated_at, patch };
  }
  const changes = current.variants.map((row) => {
    const old = input.variants.find(
      (v) =>
        v.id === row.id &&
        v.platform === row.platform &&
        v.bundle_id === row.bundle_id,
    );
    check(old, "backup variant mismatch");
    return diff("variant", row, old, [
      "base_template_id",
      "colors",
      "candidate_selections",
      "bubble_edits",
      "upload_refs",
      "preview_metadata",
    ]);
  });
  changes.push(
    diff("bundle", current.bundle, input.bundle, [
      "title",
      "description",
      "tags",
      "status",
      "visibility",
      "pricing_type",
      "price_amount",
      "credit_cost",
      "role_draft",
      "role_draft_schema",
      "role_draft_sigs",
      "role_draft_updated_at",
      "role_draft_built_by",
    ]),
  );
  return changes.filter((c) => keys(c.patch).length);
}
function resolve(rows, key, byTitle = false) {
  const matches = rows.filter(({ bundle: b }) =>
    byTitle
      ? b.title === key
      : idPattern.test(key)
        ? b.id === key
        : b.title === key,
  );
  check(
    matches.length <= 1,
    "ambiguous title: specify --bundle <id> for upsert or use an id",
  );
  check(matches.length || byTitle, "template not found");
  return matches[0];
}
export function guard(b, o) {
  check(
    !o.apply ||
      o.command === "publish" ||
      b?.status !== "published" ||
      o["allow-published"],
    "--allow-published required",
    3,
  );
}
const privateDraft = { status: "draft", visibility: "private" };
function planVariant(v, current) {
  const row = current?.variants.find((r) => r.platform === v.platform);
  const files = v.files.map(({ slot, name, sha }) => ({
    slot,
    name,
    id: current && uuid([current.bundle.id, v.platform, slot, sha].join("/")),
  }));
  const same =
    row &&
    equal(row.colors, v.colors) &&
    equal(row.bubble_edits, v.bubbleEdits) &&
    equal(row.candidate_selections, {
      ...domain.colorCandidateSelections(v.platform, v.colors),
      ...Object.fromEntries(files.map((f) => [f.slot, f.id])),
    }) &&
    keys(row.upload_refs).length === files.length &&
    files.every(
      (f) =>
        row.upload_refs[f.slot]?.length === 1 &&
        row.upload_refs[f.slot][0].id === f.id &&
        row.upload_refs[f.slot][0].fileName === f.name,
    );
  return {
    platform: v.platform,
    files,
    colors: v.colors,
    same: !!same,
    previous: row && {
      colors: row.colors,
      files: Object.fromEntries(
        Object.entries(row.upload_refs ?? {}).map(([k, refs]) => [
          k,
          refs.map((r) => r.fileName),
        ]),
      ),
    },
  };
}
// 편집 화면이 두 variant를 함께 열 때 안내하는 항목을 미리 보여 준다(dry-run 확인용).
function roleMerge(variants) {
  if (variants.length !== 2) return undefined;
  const [android, ios] = variants.map((v) => {
    const refs = {},
      selections = {};
    for (const f of v.files) {
      const bytes = Buffer.from(f.base64, "base64");
      refs[f.slot] = [
        {
          id: v.platform + ":" + f.slot,
          fileName: f.name,
          mimeType: "image/png",
          size: bytes.length,
          catalogMetadata: {
            width: bytes.readUInt32BE(16),
            height: bytes.readUInt32BE(20),
          },
        },
      ];
      selections[f.slot] = refs[f.slot][0].id;
    }
    return {
      platform: v.platform,
      view: domain.systemVariantToThemeDraft(
        {
          platform: v.platform,
          baseTemplateId: "basic",
          overrides: {
            colors: v.colors,
            candidateSelections: selections,
            uploadRefs: refs,
            bubbleEdits: {
              geometry: {},
              markers: {},
              insets: {},
              stretch: {},
              ...v.bubbleEdits,
            },
          },
        },
        {},
      ),
    };
  });
  const results = [
    [android, ios],
    [ios, android],
  ].map(([active, other]) =>
    domain.mergeSystemVariantViews({ templateId: "basic", active, other }),
  );
  const roles = (key) => [
    ...new Set(results.flatMap((r) => r[key].map((e) => e.role))),
  ];
  return { different: roles("conflicts"), needsResize: roles("needsResize") };
}
async function upsert(o, input, current, call, record, result) {
  const { title, tags = current?.bundle.tags ?? [] } = input;
  const plan = {
    title,
    ...privateDraft,
    action: !call
      ? "offline (remote state unknown)"
      : current
        ? "update"
        : "create",
    roleMerge: roleMerge(input.variants),
    variants: input.variants.map((v) => planVariant(v, current)),
  };
  if (
    current &&
    plan.variants.every((v) => v.same) &&
    equal(current.bundle.tags, tags) &&
    current.bundle.status === "draft" &&
    current.bundle.visibility === "private" &&
    ["android", "ios"].every(
      (p) =>
        keys(current.variants.find((r) => r.platform === p)?.preview_metadata)
          .length,
    ) &&
    await domain.isRoleDraftFresh(current.bundle,current.variants)
  ) {
    plan.action = "skip";
    return plan;
  }
  if (!o.apply) return plan;
  if (!current) {
    const id = await call("createTemplate", { title, tags });
    result.id=id;
    record({ id, stage: "created" });
    current = await call("snapshot", id);
  }
  const b = current.bundle;
  for (const v of input.variants) {
    const row = current.variants.find((r) => r.platform === v.platform);
    check(row, "missing variant: " + v.platform);
    const { same, files } = planVariant(v, current);
    if (
      same &&
      equal(b.tags, tags) &&
      b.status === "draft" &&
      b.visibility === "private"
    )
      continue;
    record({ id: b.id, platform: v.platform, stage: "saving" });
    await call("saveTemplate", {
      ...v,
      files: v.files.map((f, i) => ({ ...f, id: files[i].id })),
      id: row.id,
      bundleId: b.id,
      title,
      tags,
      description: b.description,
      pricingType: b.pricing_type,
      priceAmount: b.price_amount,
      creditCost: b.credit_cost,
    });
    record({ id: b.id, platform: v.platform, stage: "saved" });
  }
  const saved = await call("snapshot", b.id);
  for (const p of ["android", "ios"]) {
    const row = saved.variants.find((r) => r.platform === p);
    check(row, "missing variant: " + p);
    if (!keys(row.preview_metadata).length) {
      await call("regenerate", row.id);
      check(
        keys(
          (await call("snapshot", b.id)).variants.find((r) => r.id === row.id)
            ?.preview_metadata,
        ).length,
        "empty preview: " + p,
      );
    }
  }
  await call("rebuild", b.id);
  return { ...plan, id: b.id };
}
export async function execute(o, input, call, ref = "offline", journal = {}) {
  const { command, targets, apply } = o;
  const rows = call ? await call("templates") : [];
  if (command === "list") return rows.map((r) => summary(r));
  if (command === "show") return summary(resolve(rows, targets[0]), true);
  let selected;
  if (command === "upsert") {
    const current = o.bundle
      ? resolve(rows, o.bundle)
      : resolve(rows, input.title, true);
    check(
      !current || current.bundle.title === input.title,
      "bundle title mismatch",
    );
    selected = [current];
  } else if (command === "restore") {
    check(idPattern.test(input.bundle.id));
    selected = [resolve(rows, input.bundle.id)];
    guard(input.bundle, o);
  } else selected = o.all ? rows : targets.map((t) => resolve(rows, t));
  for (const r of selected) guard(r?.bundle, o);
  const results = [];
  for (const current of new Set(selected)) {
    const result={id:current?.bundle.id??null,backup:null};
    try {
      await processTemplate(current,result);
      if(apply)journal.record({id:result.id,done:true})
    } catch(error){
      if(!apply)throw error;
      result.error=error?.cliCode?error.message:"template operation failed";
      journal.record({id:result.id,backup:result.backup,error:result.error,done:false})
    }
    results.push(result);
  }
  return {runId:journal.runId, ref, apply, command, results };

  async function processTemplate(current,result){
    if (apply && current) {
      const fresh = await call("snapshot", current.bundle.id);
      guard(fresh.bundle, o);
      check(
        fresh.bundle.updated_at === current.bundle.updated_at &&
          fresh.variants.length === current.variants.length &&
          fresh.variants.every((row) =>
            current.variants.some(
              (old) => old.id === row.id && old.updated_at === row.updated_at,
            ),
          ),
        "template changed since selection; retry",
      );
      current = fresh;
    }
    const b = current?.bundle,
      id = b?.id;
    result.before=b && summary(current);
    const start = () => {
      if (!apply) return;
      if (current) result.backup = backup(ref, current);
      journal.record({ id, backup: result.backup, stage: "before-write" });
    };
    if (command === "patch" || command === "preview") {
      Object.assign(result, await executePatch(o, input, current, call, ref, start));
    } else if (command === "upsert") {
      start();
      result.plan = await upsert(o, input, current, call, journal.record,result);
    } else if (command === "restore") {
      const changes = restoreDiff(current, input, ref);
      result.diff = changes.map(({ id, kind, patch }) => {
        const before =
          kind === "bundle" ? b : current.variants.find((r) => r.id === id);
        const after = { ...before, ...patch };
        return {
          id,
          fields: keys(patch),
          ...(kind === "variant"
            ? { before: slots(before), after: slots(after) }
            : {
                title: after.title,
                status: after.status,
                visibility: after.visibility,
              }),
        };
      });
      if (apply && changes.length) {
        start();
        for (const change of changes) await call("compareUpdate", change);
      }
    } else if (command === "publish") {
      result.after = { status: o.status, visibility: o.visibility };
      if (apply) {
        start();
        await call("publishTemplate", { id, ...result.after });
      }
    } else {
      const stale=command==="reset" && !(await domain.isRoleDraftFresh(b,current.variants))
      const changes = current.variants
        .map((row) => ({
          row,
          ...(command === "reset" ? resetDiff(row, o.slots.split(",")) : {}),
        }))
        .filter((c) => !c.patch || keys(c.patch).length || stale || !keys(c.row.preview_metadata).length);
      result.diff = changes.map(({ row, removed }) => ({
        id: row.id,
        platform: row.platform,
        removed,
        regenerate: true,
      }));
      if (apply && changes.length) {
        start();
        for (const { row, patch } of changes) {
          if (keys(patch).length)
            await call("compareUpdate", {
              kind: "variant",
              id: row.id,
              updated_at: row.updated_at,
              patch,
            });
          await call("regenerate", row.id);
        }
        if (command === "reset") await call("rebuild", id);
      }
    }
  }
}
