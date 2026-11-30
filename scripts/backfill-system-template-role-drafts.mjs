#!/usr/bin/env node
import { readFileSync, writeFileSync } from "node:fs";
import { register } from "node:module";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { normalizeDump } from "./audit-system-template-roles.mjs";

const columns = ["role_draft", "role_draft_schema", "role_draft_sigs", "role_draft_built_by", "role_draft_updated_at"];
const fields = (row) => Object.fromEntries(columns.map((key) => [key, row[key] ?? null]));
const readJson = (path) => JSON.parse(readFileSync(path, "utf8").replace(/^\uFEFF/, ""));

export function parseArgs(args) {
  const result = {};
  for (let i = 0; i < args.length; i++) {
    const name = args[i];
    if (["--apply", "--verify", "--supabase"].includes(name)) result[name.slice(2)] = true;
    else if (["--dump", "--project", "--backup", "--restore"].includes(name) && args[i + 1] && !args[i + 1].startsWith("--")) result[name.slice(2)] = args[++i];
    else throw new Error("잘못된 옵션입니다.");
  }
  if (result.apply && (!result.project || !result.backup || result.restore || result.dump)) throw new Error("적용하려면 프로젝트와 새 백업 경로가 필요하며 REST 입력만 허용됩니다.");
  if (result.restore && (!result.project || result.dump || result.verify || result.apply)) throw new Error("복원에는 프로젝트 확인이 필요합니다.");
  if (result.dump && result.supabase) throw new Error("입력은 하나만 지정하세요.");
  return result;
}

export async function run(options, { env = process.env, fetchImpl = globalThis.fetch, onFailures = () => {} } = {}) {
  const { buildSystemRoleDraft } = await import("@/lib/theme/role/systemStore/draft");
  const { isRoleDraftFresh, computeVariantSig } = await import("@/lib/theme/role/systemStore/signature");
  const { composeRoleDraft, canon } = await import("@/lib/theme/role/systemStore/classify");
  const { projectSystemStoreDraft } = await import("@/lib/theme/role/systemStore/projection");
  const base = env.NEXT_PUBLIC_SUPABASE_URL;
  const key = env.SUPABASE_SECRET_KEY;
  if (!options.dump && (!base || !key)) throw new Error("접속 환경 변수가 필요합니다.");
  if (options.apply || options.restore) {
    let hostname;
    try { hostname = new URL(base).hostname; } catch { throw new Error("접속 설정이 올바르지 않습니다."); }
    if (options.project === "local" ? !["127.0.0.1", "localhost"].includes(hostname) : hostname !== `${options.project}.supabase.co`) throw new Error("프로젝트가 일치하지 않습니다.");
  }
  const headers = { apikey: key, authorization: `Bearer ${key}` };
  const request = async (path, init) => {
    let response;
    try { response = await fetchImpl(`${base.replace(/\/+$/, "")}/rest/v1/${path}`, init); } catch { throw new Error("서버 요청에 실패했습니다."); }
    if (!response.ok) throw new Error("서버 요청에 실패했습니다.");
    return response;
  };
  const readTable = async (table, select) => {
    const all = [];
    for (let offset = 0; ; offset += 500) {
      const response = await request(`${table}?select=${select}&order=id.asc&limit=500&offset=${offset}`, { headers });
      const rows = await response.json();
      if (!Array.isArray(rows)) throw new Error("서버 응답 형식이 올바르지 않습니다.");
      all.push(...rows);
      if (rows.length < 500) return all;
    }
  };
  const patch = async (id, values) => {
    await request(`system_template_bundles?id=eq.${encodeURIComponent(id)}`, { method: "PATCH", headers: { ...headers, "content-type": "application/json", prefer: "return=representation" }, body: JSON.stringify(values) }).then(async (response) => {
      const rows = await response.json();
      if (!Array.isArray(rows) || rows.length !== 1) throw new Error("대상 묶음 변경에 실패했습니다.");
    });
  };
  if (options.restore) {
    const backup = readJson(options.restore);
    if (!Array.isArray(backup) || backup.some((row) => typeof row.id !== "string" || columns.some((column) => !(column in row)))) throw new Error("백업 형식이 올바르지 않습니다.");
    for (const row of backup) await patch(row.id, fields(row));
    return `복원: ${backup.length}건`;
  }
  let input;
  if (options.dump) {
    const raw = readJson(options.dump);
    const normalized = normalizeDump(raw);
    const originals = raw.bundles ?? raw.system_template_bundles ?? [];
    input = { ...normalized, bundles: normalized.bundles.map((row) => ({ ...row, ...originals.find((item) => item.id === row.id) })) };
  } else {
    const bundles = await readTable("system_template_bundles", `id,title,${columns.join(",")}`);
    const variants = await readTable("system_template_variants", "id,bundle_id,platform,base_template_id,colors,candidate_selections,bubble_edits,upload_refs");
    input = { bundles, variants };
  }
  const results = { "채울 것": [], "이미 fresh라 건너뜀": [], "실패": [] };
  const pending = [];
  for (const bundle of input.bundles) {
    const rows = input.variants.filter((row) => row.bundle_id === bundle.id);
    const label = `${bundle.title ?? "제목 없음"} (${bundle.id})`;
    try {
      const fresh = await isRoleDraftFresh(bundle, rows);
      if (options.verify) {
        if (!fresh) throw new Error();
        const expected = buildSystemRoleDraft(bundle, rows).draft;
        for (const row of rows) {
          const p = row.platform;
          const project = (draft) => projectSystemStoreDraft(composeRoleDraft(draft.base, draft.overrides[p]), p, draft.ids[p]);
          if (JSON.stringify(canon(project(bundle.role_draft))) !== JSON.stringify(canon(project(expected)))) throw new Error();
        }
        results["이미 fresh라 건너뜀"].push(label);
      } else if (fresh) results["이미 fresh라 건너뜀"].push(label);
      else {
        const { draft } = buildSystemRoleDraft(bundle, rows);
        const sigs = { android: null, ios: null };
        for (const row of rows) sigs[row.platform] = await computeVariantSig(row);
        pending.push({ bundle, values: { role_draft: draft, role_draft_schema: 1, role_draft_sigs: sigs, role_draft_built_by: "backfill-script@1", role_draft_updated_at: new Date().toISOString() } });
        results["채울 것"].push(label);
      }
    } catch { results["실패"].push(label); }
  }
  if (options.apply) {
    writeFileSync(options.backup, JSON.stringify(pending.map(({ bundle }) => ({ id: bundle.id, ...fields(bundle) })), null, 2), { flag: "wx", mode: 0o600 });
    for (const item of pending) await patch(item.bundle.id, item.values);
  }
  onFailures(results["실패"].length);
  return Object.entries(results).map(([name, rows]) => `${name}: ${rows.length}건${rows.length ? `\n${rows.join("\n")}` : ""}`).join("\n");
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    register("./lib/ts-alias-hooks.mjs", import.meta.url);
    process.stdout.write(`${await run(parseArgs(process.argv.slice(2)), { onFailures: (count) => { if (count > 0) process.exitCode = 1; } })}\n`);
  } catch {
    process.stderr.write("실행에 실패했습니다. 옵션, 입력 및 백업 경로를 확인하세요.\n");
    process.exitCode = 1;
  }
}
