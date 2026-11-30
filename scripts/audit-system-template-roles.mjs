#!/usr/bin/env node
/**
 * 서버 시스템 템플릿 role 감사 (S10-0). 읽기 전용이다.
 *
 * 무엇을 하는가
 * -------------
 * bundle마다 iOS/Android variant 행을 role 단위로 분류한다(같다 / 한쪽에만 있다 / 다르다 / 종류가 다르다 / 크기 판정 불가).
 * 분류 규칙과 라운드트립 검증은 `lib/theme/role/systemStore/`에 있고, 이 스크립트는 입력을 읽어 그 함수를 호출하고
 * 리포트를 표준 출력에 쓴다. 값을 고치거나 저장하는 동작은 이 스크립트에 없다.
 *
 * 안전 장치
 * ---------
 * - 쓰기 수단이 없다: `--apply`·`--restore` 같은 옵션도, 파일·DB 쓰기 호출도 없다. 리포트는 표준 출력으로만 나간다
 *   (파일이 필요하면 셸에서 리다이렉트한다).
 * - 입력은 둘 중 하나다. ① JSON 덤프 파일(주 경로) ② Supabase REST의 GET 조회(부가 경로).
 * - 접속 정보는 이 스크립트가 파일에서 읽지 않는다. ②는 실행하는 셸에 사용자가 직접 넣은 환경 변수만 쓰고,
 *   URL·키·프로젝트 ref를 출력하거나 저장하지 않는다(오류 메시지에도 넣지 않는다).
 * - 리포트에는 값 본문이 없다: bundle은 제목·ID·상태, role은 이름과 분류 건수만 나온다. 이미지 바이트·서명 URL·사용자 정보 없음.
 *
 * 덤프 형식 (JSON, UTF-8)
 * -----------------------
 *   { "bundles":  [ { "id", "title", "status", "visibility" }, ... ],
 *     "variants": [ { "id", "bundle_id", "platform", "base_template_id",
 *                     "colors", "candidate_selections", "bubble_edits", "upload_refs" }, ... ] }
 * 키 이름은 `system_template_bundles`/`system_template_variants`도 받는다. 아래 SQL 한 번의 결과(한 셀의 JSON)를 그대로 저장해도 된다.
 *
 *   select json_build_object(
 *     'bundles',  (select json_agg(b order by b.id) from (select id, title, status, visibility from public.system_template_bundles) b),
 *     'variants', (select json_agg(v order by v.id) from (select id, bundle_id, platform, base_template_id, colors, candidate_selections, bubble_edits, upload_refs from public.system_template_variants) v)
 *   );
 *
 * 사용법 (저장소 루트에서)
 * -----------------------
 *   npm run audit:system-template-roles -- --dump <덤프.json>
 *   npm run audit:system-template-roles -- --dump <덤프.json> --json          # 값 본문 없는 요약 JSON
 *   npm run audit:system-template-roles -- --dump <덤프.json> --bundle <id>   # 한 bundle의 role별 분류 목록
 *   npm run audit:system-template-roles -- --supabase                         # 환경 변수 NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SECRET_KEY로 GET 조회
 *   npm run audit:system-template-roles -- --supabase --url-env MY_URL --key-env MY_KEY   # 다른 이름의 환경 변수 사용
 *
 * `npm run`이 `node --experimental-transform-types`로 실행하는 이유: 분류기가 저장소의 TypeScript 소스를 그대로 쓰기 때문이다
 * (`scripts/lib/ts-alias-hooks.mjs`가 `@/` 별칭만 해석한다. 새 의존성 없음).
 */

import { readFileSync } from "node:fs";
import { register } from "node:module";
import { basename, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const usage = `사용법:
  npm run audit:system-template-roles -- --dump <덤프.json> [--json] [--bundle <id>]
  npm run audit:system-template-roles -- --supabase [--url-env <이름>] [--key-env <이름>] [--json] [--bundle <id>]
읽기 전용입니다. 덤프 형식과 SQL은 scripts/audit-system-template-roles.mjs 머리말을 보세요.`;

const defaultUrlEnv = "NEXT_PUBLIC_SUPABASE_URL";
const defaultKeyEnv = "SUPABASE_SECRET_KEY";
const pageSize = 500;

export function parseArgs(argv) {
  const options = { dump: undefined, supabase: false, json: false, bundle: undefined, urlEnv: defaultUrlEnv, keyEnv: defaultKeyEnv, help: false };
  const valueOf = (index, flag) => {
    const value = argv[index + 1];
    if (value === undefined || value.startsWith("--")) throw new Error(`${flag} 뒤에 값이 필요합니다.`);
    return value;
  };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--dump") options.dump = valueOf(index++, arg);
    else if (arg === "--bundle") options.bundle = valueOf(index++, arg);
    else if (arg === "--url-env") options.urlEnv = valueOf(index++, arg);
    else if (arg === "--key-env") options.keyEnv = valueOf(index++, arg);
    else if (arg === "--supabase") options.supabase = true;
    else if (arg === "--json") options.json = true;
    else if (arg === "--help" || arg === "-h") options.help = true;
    else throw new Error(`알 수 없는 옵션: ${arg}`);
  }
  if (!options.help && Boolean(options.dump) === options.supabase) throw new Error("--dump <파일> 또는 --supabase 중 하나만 지정하세요.");
  return options;
}

const isRecord = (value) => typeof value === "object" && value !== null && !Array.isArray(value);

function findTables(value, depth = 0) {
  if (isRecord(value)) {
    const bundles = value.bundles ?? value.system_template_bundles;
    const variants = value.variants ?? value.system_template_variants;
    if (Array.isArray(variants)) return { bundles: Array.isArray(bundles) ? bundles : undefined, variants };
    if (depth < 2) {
      for (const child of Object.values(value)) {
        const found = findTables(child, depth + 1);
        if (found) return found;
      }
    }
  }
  if (Array.isArray(value) && depth < 2) {
    // SQL 편집기가 결과를 `[{ "json_build_object": {...} }]` 한 행으로 주는 경우.
    for (const child of value) {
      const found = findTables(child, depth + 1);
      if (found) return found;
    }
    // variant 행 배열 자체(각 행에 `system_template_bundles` 조인 객체가 있을 수 있다).
    if (value.length > 0 && value.every((row) => isRecord(row) && "bundle_id" in row)) return { bundles: undefined, variants: value };
  }
  return undefined;
}

/** 덤프 JSON을 `{ bundles, variants }`로 만든다. 모양이 틀리면 값 없이 위치만 알려 주는 오류를 던진다. */
export function normalizeDump(json) {
  const tables = findTables(json);
  if (!tables) throw new Error("덤프 형식이 맞지 않습니다: variants 배열을 찾지 못했습니다.");
  const variants = tables.variants.map((row, index) => {
    if (!isRecord(row)) throw new Error(`덤프 형식이 맞지 않습니다: variants[${index}]가 객체가 아닙니다.`);
    for (const key of ["id", "bundle_id", "platform"]) {
      if (typeof row[key] !== "string" || row[key] === "") throw new Error(`덤프 형식이 맞지 않습니다: variants[${index}].${key}`);
    }
    return row;
  });
  const embedded = variants.map((row) => row.system_template_bundles).filter(isRecord);
  const rawBundles = tables.bundles ?? embedded;
  const bundles = [];
  const seen = new Set();
  rawBundles.forEach((row, index) => {
    if (!isRecord(row) || typeof row.id !== "string" || row.id === "") throw new Error(`덤프 형식이 맞지 않습니다: bundles[${index}].id`);
    if (seen.has(row.id)) return;
    seen.add(row.id);
    bundles.push({ id: row.id, title: row.title, status: row.status, visibility: row.visibility });
  });
  return { bundles, variants };
}

export function loadFromDump(path) {
  let text;
  try {
    text = readFileSync(resolve(path), "utf8");
  } catch {
    throw new Error("덤프 파일을 읽을 수 없습니다.");
  }
  let json;
  try {
    json = JSON.parse(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text);
  } catch {
    throw new Error("덤프 파일이 올바른 JSON이 아닙니다.");
  }
  return { ...normalizeDump(json), source: `덤프 파일: ${basename(path)}` };
}

const bundleColumns = "id,title,status,visibility";
const variantColumns = "id,bundle_id,platform,base_template_id,colors,candidate_selections,bubble_edits,upload_refs";

/**
 * Supabase REST를 GET으로만 읽는다(부가 경로). 접속 정보는 `env`(보통 `process.env`)에서만 받고, URL·키는 어디에도 출력하지 않는다.
 * `fetchImpl`은 테스트용 주입 지점이다.
 */
export async function loadFromSupabase({ env, urlEnv = defaultUrlEnv, keyEnv = defaultKeyEnv, fetchImpl = globalThis.fetch }) {
  const baseUrl = env[urlEnv];
  const key = env[keyEnv];
  if (!baseUrl || !key) throw new Error(`환경 변수 ${urlEnv} 와 ${keyEnv} 가 실행하는 셸에 있어야 합니다(값은 출력하지 않습니다).`);
  const headers = { apikey: key, authorization: `Bearer ${key}` };
  const readTable = async (table, columns) => {
    const rows = [];
    for (let offset = 0; ; offset += pageSize) {
      const url = `${baseUrl.replace(/\/+$/, "")}/rest/v1/${table}?select=${columns}&order=id.asc&limit=${pageSize}&offset=${offset}`;
      let response;
      try {
        response = await fetchImpl(url, { headers });
      } catch {
        throw new Error(`${table} 조회에 연결하지 못했습니다.`);
      }
      if (!response.ok) throw new Error(`${table} 조회가 실패했습니다(HTTP ${response.status}).`);
      const page = await response.json();
      if (!Array.isArray(page)) throw new Error(`${table} 조회 결과 형식이 맞지 않습니다.`);
      rows.push(...page);
      if (page.length < pageSize) return rows;
    }
  };
  const bundles = await readTable("system_template_bundles", bundleColumns);
  const variants = await readTable("system_template_variants", variantColumns);
  return { ...normalizeDump({ bundles, variants }), source: "Supabase 직접 읽기(GET만, 접속 정보 비공개)" };
}

/** 값 본문이 없는 요약(`--json`). `bundles`의 `base`·`overrides`·`carried`에는 값이 들어 있어 내보내지 않는다. */
export function toPublicSummary(summary) {
  const { bundles, ...rest } = summary;
  return {
    ...rest,
    bundles: bundles.map((bundle) => ({
      bundleId: bundle.bundleId,
      title: bundle.title,
      status: bundle.status,
      visibility: bundle.visibility,
      pairing: bundle.pairing,
      roles: bundle.roles,
      roundTrip: bundle.roundTrip,
      issues: bundle.issues,
    })),
  };
}

/** `--bundle <id>`: 한 bundle의 entry(role·버킷·분류)를 값 없이 나열한다. */
export function formatBundleDetail(summary, bundleId) {
  const bundle = summary.bundles.find((candidate) => candidate.bundleId === bundleId);
  if (!bundle) return `bundle ${bundleId} 을(를) 입력에서 찾지 못했습니다.`;
  const lines = [`# bundle ${bundle.bundleId} (${bundle.title ?? "제목 없음"}) — 짝 ${bundle.pairing}`, ""];
  for (const entry of [...bundle.entries].sort((a, b) => (a.role < b.role ? -1 : a.role > b.role ? 1 : a.bucket < b.bucket ? -1 : 1))) {
    lines.push(`- ${entry.role} [${entry.bucket}] ${entry.class}${entry.detail ? ` (${entry.detail})` : ""}${entry.derived ? " (집계 제외)" : ""} — ${entry.platforms.join("+")}`);
  }
  return lines.join("\n");
}

export async function runAudit(input, { json = false, bundle, generatedAt } = {}) {
  const { auditSystemTemplates, formatAuditReport } = await import("@/lib/theme/role/systemStore/audit");
  const summary = auditSystemTemplates({ bundles: input.bundles, variants: input.variants });
  if (json) return JSON.stringify(toPublicSummary(summary), null, 2);
  const report = formatAuditReport(summary, { source: input.source, generatedAt });
  return bundle ? `${report}\n\n${formatBundleDetail(summary, bundle)}` : report;
}

async function main() {
  let options;
  try {
    options = parseArgs(process.argv.slice(2));
  } catch (error) {
    process.stderr.write(`${error.message}\n${usage}\n`);
    return 1;
  }
  if (options.help) {
    process.stdout.write(`${usage}\n`);
    return 0;
  }
  try {
    register("./lib/ts-alias-hooks.mjs", import.meta.url);
    const input = options.dump ? loadFromDump(options.dump) : await loadFromSupabase({ env: process.env, urlEnv: options.urlEnv, keyEnv: options.keyEnv });
    const output = await runAudit(input, { json: options.json, bundle: options.bundle, generatedAt: new Date().toISOString() });
    process.stdout.write(`${output}\n`);
    return 0;
  } catch (error) {
    const message = error instanceof Error ? error.message : "알 수 없는 오류";
    process.stderr.write(`${message}\n`);
    if (/ERR_UNKNOWN_FILE_EXTENSION|ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX|ERR_MODULE_NOT_FOUND/.test(String(error?.code ?? message))) {
      process.stderr.write("npm run audit:system-template-roles -- ... 로 실행하세요(node --experimental-transform-types 필요).\n");
    }
    return 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  process.exitCode = await main();
}
