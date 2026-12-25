import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it, vi } from "vitest";
import { makeRow, squareGeometry } from "../lib/theme/role/systemStore/testFixtures";
import { formatBundleDetail, loadFromSupabase, normalizeDump, parseArgs, runAudit, toPublicSummary } from "./audit-system-template-roles.mjs";

// 테스트마다 Node 프로세스를 새로 띄워, 다른 작업과 겹치면 기본 제한 5초를 넘긴다.
vi.setConfig({ testTimeout: 20_000 });

const scriptPath = path.resolve("scripts/audit-system-template-roles.mjs");
const source = readFileSync(scriptPath, "utf8");
/** 주석을 뺀 코드. 정적 검사는 코드만 본다(머리말 설명에 "쓰기" 같은 단어가 있어도 된다). */
const code = source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

const SECRET_ASSET = "SECRET-ASSET-ID";
const SECRET_PATH = "system-templates/SECRET-VARIANT/x.png";

function syntheticDump() {
  return {
    bundles: [
      { id: "b1", title: "감사 대상 템플릿", status: "published", visibility: "public" },
      { id: "b2", title: "말풍선 템플릿", status: "draft", visibility: "private" },
    ],
    variants: [
      makeRow("android", { bundleId: "b1", id: "b1-a", colors: { main_title_color: "#FFAA0000" }, images: { main_background: [{ n: "a", catalog: { assetId: SECRET_ASSET } }] } }),
      makeRow("ios", { bundleId: "b1", id: "b1-i", colors: { main_title_color: "#FF00AA00" }, images: { main_background: [{ n: "i", catalog: { assetId: `${SECRET_ASSET}-2` }, size: 64 }] } }),
      makeRow("android", { bundleId: "b2", id: "b2-a", images: { bubble_me_1: [{ n: "b", storagePath: SECRET_PATH }] }, geometry: { bubble_me_1: squareGeometry } }),
      makeRow("ios", { bundleId: "b2", id: "b2-i", images: { bubble_me_1: [{ n: "b2", storagePath: SECRET_PATH }] } }),
    ],
  };
}

describe("audit-system-template-roles: 쓰기 수단이 없다(정적 검사)", () => {
  it("쓰기·삭제·RPC 호출, HTTP 쓰기 메서드, 파일 쓰기, 쓰기 옵션이 코드에 없다", () => {
    expect(code).not.toMatch(/\.(insert|update|upsert|delete|rpc|remove)\s*\(/i);
    expect(code).not.toMatch(/\b(POST|PATCH|PUT|DELETE)\b/);
    expect(code).not.toMatch(/\bmethod\s*:/);
    expect(code).not.toMatch(/\b(writeFile|writeFileSync|appendFile|appendFileSync|createWriteStream|mkdirSync|rmSync|unlinkSync|renameSync|copyFile|copyFileSync|truncateSync)\b/);
    expect(code).not.toMatch(/--(apply|restore|force|write|execute)\b/);
    expect(code).not.toMatch(/child_process|\bexec(Sync|File)?\(|\bspawn\(/);
  });

  it("환경 파일을 읽지 않고 접속 정보를 출력하지 않는다", () => {
    // `.env*` 파일 경로 문자열(`process.env`는 환경 변수라 허용).
    expect(code).not.toMatch(/["'`/\\]\.env/);
    expect(code).not.toMatch(/\.env\.(local|production|development|supabase)/);
    expect(code).not.toMatch(/dotenv/);
    // 출력 호출(stdout/stderr write)의 인자에 env·키·URL 변수가 들어가지 않는다.
    const outputs = code.match(/process\.std(?:out|err)\.write\([^;]*\)/g) ?? [];
    expect(outputs.length).toBeGreaterThan(0);
    for (const call of outputs) expect(call).not.toMatch(/\b(env|key|baseUrl|url|headers|authorization)\b/i);
  });

  it("fetch는 GET 조회 한 곳이고 읽는 테이블은 두 개뿐이다", () => {
    expect(code.match(/fetchImpl\(/g)).toHaveLength(1);
    expect([...code.matchAll(/readTable\("([a-z_]+)"/g)].map((match) => match[1])).toEqual(["system_template_bundles", "system_template_variants"]);
  });
});

describe("audit-system-template-roles: 입력", () => {
  it("parseArgs: --dump 또는 --supabase 하나만 받고, 모르는 옵션·값 빠진 옵션은 거부한다", () => {
    expect(parseArgs(["--dump", "a.json"]).dump).toBe("a.json");
    expect(parseArgs(["--supabase", "--url-env", "U", "--key-env", "K"])).toMatchObject({ supabase: true, urlEnv: "U", keyEnv: "K" });
    expect(() => parseArgs([])).toThrow();
    expect(() => parseArgs(["--dump", "a.json", "--supabase"])).toThrow();
    expect(() => parseArgs(["--dump", "a.json", "--apply"])).toThrow(/알 수 없는 옵션/);
    expect(() => parseArgs(["--dump"])).toThrow();
  });

  it("normalizeDump: 키 이름 두 가지, SQL 한 행 감싸기, 조인된 variant 배열을 받고 모양이 틀리면 값 없이 위치만 알린다", () => {
    const dump = syntheticDump();
    expect(normalizeDump(dump).variants).toHaveLength(4);
    expect(normalizeDump({ system_template_bundles: dump.bundles, system_template_variants: dump.variants }).bundles).toHaveLength(2);
    expect(normalizeDump([{ json_build_object: dump }]).variants).toHaveLength(4);
    const joined = dump.variants.map((row) => ({ ...row, system_template_bundles: { id: row.bundle_id, title: "조인", status: "published", visibility: "public" } }));
    expect(normalizeDump(joined).bundles.map((bundle) => bundle.id)).toEqual(["b1", "b2"]);
    expect(() => normalizeDump({})).toThrow(/variants/);
    expect(() => normalizeDump({ variants: [{ id: "x", bundle_id: "b" }] })).toThrow("variants[0].platform");
  });
});

describe("audit-system-template-roles: Supabase 부가 경로(가짜 fetch)", () => {
  const SENTINEL_URL = "https://sentinel-project-ref.example.test";
  const SENTINEL_KEY = "sentinel-secret-key-value";

  it("GET 조회만 하고(메서드·본문 없음) 두 테이블을 읽는다", async () => {
    const calls = [];
    const dump = syntheticDump();
    const fetchImpl = async (url, init) => {
      calls.push({ url, init });
      const table = url.includes("system_template_bundles") ? dump.bundles : dump.variants;
      return { ok: true, status: 200, json: async () => table };
    };
    const loaded = await loadFromSupabase({ env: { NEXT_PUBLIC_SUPABASE_URL: SENTINEL_URL, SUPABASE_SECRET_KEY: SENTINEL_KEY }, fetchImpl });
    expect(loaded.variants).toHaveLength(4);
    expect(calls).toHaveLength(2);
    for (const { url, init } of calls) {
      expect(url.startsWith(`${SENTINEL_URL}/rest/v1/system_template_`)).toBe(true);
      expect(Object.keys(init)).toEqual(["headers"]);
    }
    expect(loaded.source).not.toContain("sentinel");
  });

  it("실패해도 오류 메시지에 URL·키를 넣지 않는다", async () => {
    const env = { NEXT_PUBLIC_SUPABASE_URL: SENTINEL_URL, SUPABASE_SECRET_KEY: SENTINEL_KEY };
    const messages = [];
    for (const fetchImpl of [
      async () => ({ ok: false, status: 401, json: async () => ({}) }),
      async () => {
        throw new Error(`boom ${SENTINEL_URL} ${SENTINEL_KEY}`);
      },
      async () => ({ ok: true, status: 200, json: async () => ({ not: "array" }) }),
    ]) {
      await loadFromSupabase({ env, fetchImpl }).catch((error) => messages.push(error.message));
    }
    await loadFromSupabase({ env: {}, fetchImpl: async () => ({}) }).catch((error) => messages.push(error.message));
    expect(messages).toHaveLength(4);
    for (const message of messages) {
      expect(message).not.toContain(SENTINEL_URL);
      expect(message).not.toContain(SENTINEL_KEY);
    }
  });
});

describe("audit-system-template-roles: 리포트", () => {
  it("runAudit: 리포트·요약 JSON·bundle 상세 어디에도 값 본문(에셋 ID·경로·색)이 없다", async () => {
    const input = { ...normalizeDump(syntheticDump()), source: "덤프 파일: dump.json" };
    const report = await runAudit(input, { generatedAt: "2026-12-01T00:00:00.000Z", bundle: "b2" });
    const json = await runAudit(input, { json: true });
    expect(report).toContain("감사 대상 템플릿");
    expect(report).toContain("main_background(");
    expect(report).toContain("# bundle b2");
    expect(JSON.parse(json).bundleCount).toBe(2);
    for (const text of [report, json]) {
      for (const secret of [SECRET_ASSET, SECRET_PATH, "SECRET-VARIANT", "#FFAA0000", "#FF00AA00"]) expect(text).not.toContain(secret);
    }
    expect(formatBundleDetail({ bundles: [] }, "nope")).toContain("찾지 못했습니다");
    expect(Object.keys(toPublicSummary({ bundles: [], a: 1 }))).toEqual(["a", "bundles"]);
  });
});

describe("audit-system-template-roles: 실제 실행(합성 덤프 파일, DB·네트워크 없음)", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "audit-roles-"));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  const dumpPath = path.join(dir, "dump.json");
  writeFileSync(dumpPath, JSON.stringify(syntheticDump()));
  const run = (...args) =>
    spawnSync(process.execPath, ["--experimental-transform-types", "--no-warnings", scriptPath, ...args], {
      encoding: "utf8",
      // 접속 정보가 환경에 있어도 --dump 경로는 쓰지 않는다. 일부러 sentinel을 넣어 새어 나오는지 본다.
      env: { ...process.env, NEXT_PUBLIC_SUPABASE_URL: "https://leak-check.example.test", SUPABASE_SECRET_KEY: "leak-check-key" },
      cwd: path.resolve("."),
    });

  it("덤프를 읽어 리포트를 표준 출력에 쓰고, 파일을 만들지 않으며, 접속 정보를 내지 않는다", () => {
    const before = readdirSync(dir).sort();
    const result = run("--dump", dumpPath);
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toContain("# 서버 시스템 템플릿 role 감사 리포트 (읽기 전용)");
    expect(result.stdout).toContain("덤프 파일: dump.json");
    expect(result.stdout).toContain("bundle 2개, variant 4행");
    expect(result.stdout + result.stderr).not.toMatch(/leak-check|SECRET-ASSET|SECRET-VARIANT/);
    expect(readdirSync(dir).sort()).toEqual(before);
  }, 30_000);

  it("--json은 파싱되는 요약을, --bundle은 한 bundle의 role 목록을 낸다", () => {
    expect(JSON.parse(run("--dump", dumpPath, "--json").stdout).pairing.both).toBe(2);
    expect(run("--dump", dumpPath, "--bundle", "b1").stdout).toContain("# bundle b1");
  }, 30_000);

  it("잘못된 사용·없는 파일은 종료 코드 1이고 사용법만 알린다", () => {
    expect(run().status).toBe(1);
    expect(run("--dump", dumpPath, "--apply").status).toBe(1);
    const missing = run("--dump", path.join(dir, "nope.json"));
    expect(missing.status).toBe(1);
    expect(missing.stderr).toContain("덤프 파일을 읽을 수 없습니다");
  }, 30_000);

  it("--supabase인데 환경 변수가 없으면 값 없이 이름만 알리고 실패한다", () => {
    const result = spawnSync(process.execPath, ["--experimental-transform-types", "--no-warnings", scriptPath, "--supabase"], {
      encoding: "utf8",
      env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot },
      cwd: path.resolve("."),
    });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("NEXT_PUBLIC_SUPABASE_URL");
  }, 30_000);
});
