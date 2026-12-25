import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { makeRow } from "../lib/theme/role/systemStore/testFixtures";
import { parseArgs, run } from "./backfill-system-template-role-drafts.mjs";

// 테스트마다 Node 프로세스를 새로 띄워, 다른 작업과 겹치면 기본 제한 5초를 넘긴다.
vi.setConfig({ testTimeout: 20_000 });

describe("role draft backfill", () => {
  it("sets CLI exit status for verification failures while retaining stdout", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "role-backfill-cli-"));
    const dump = path.join(dir, "dump.json");
    const cli = (...args) => spawnSync(process.execPath, ["--experimental-transform-types", "--no-warnings", "scripts/backfill-system-template-role-drafts.mjs", "--dump", dump, ...args], { encoding: "utf8" });
    try {
      writeFileSync(dump, JSON.stringify({ bundles: [], variants: [] }));
      const success = cli("--verify");
      expect(success.status).toBe(0);
      expect(success.stdout).toContain("실패: 0건");
      writeFileSync(dump, JSON.stringify({ bundles: [{ id: "b1", title: "stale" }], variants: [] }));
      const failure = cli("--verify");
      expect(failure.status).toBe(1);
      expect(failure.stdout).toContain("실패: 1건");
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
  it("requires explicit apply safeguards", () => {
    expect(() => parseArgs(["--apply"])).toThrow();
    expect(() => parseArgs(["--apply", "--project", "sentinel"])).toThrow();
    expect(() => parseArgs(["--apply", "--backup", "file"])).toThrow();
  });
  it("limits local project confirmation to loopback and preserves remote ref checks", async () => {
    const fetchImpl = async () => ({ ok: true, json: async () => [] });
    const check = (url, project) => run({ restore: "missing-backup.json", project }, { env: { NEXT_PUBLIC_SUPABASE_URL: url, SUPABASE_SECRET_KEY: "test" }, fetchImpl });
    for (const url of ["http://127.0.0.1:54321", "http://localhost:54321"]) {
      await expect(check(url, "local")).rejects.toThrow(/ENOENT/);
      await expect(check(url, "other")).rejects.toThrow("프로젝트가 일치하지 않습니다.");
    }
    await expect(check("https://example.supabase.co", "local")).rejects.toThrow("프로젝트가 일치하지 않습니다.");
    await expect(check("https://example.supabase.co", "example")).rejects.toThrow(/ENOENT/);
    await expect(check("https://example.supabase.co", "other")).rejects.toThrow("프로젝트가 일치하지 않습니다.");
  });
  it("backs up before writing, skips fresh rows and restores only five columns", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "role-backfill-"));
    const backup = path.join(dir, "backup.json");
    const env = { NEXT_PUBLIC_SUPABASE_URL: "https://sentinel.supabase.co", SUPABASE_SECRET_KEY: "sentinel-key" };
    const bundle = { id: "b1", title: "템플릿", role_draft: null, role_draft_schema: null, role_draft_sigs: null, role_draft_built_by: null, role_draft_updated_at: null };
    const original = structuredClone(bundle);
    const variants = [makeRow("android", { bundleId: "b1", id: "a" })];
    const patches = [];
    const fetchImpl = async (url, init) => {
      if (init.method === "PATCH") {
        expect(readFileSync(backup, "utf8")).toBeTruthy();
        const body = JSON.parse(init.body);
        patches.push(body);
        Object.assign(bundle, body);
        return { ok: true, json: async () => [bundle] };
      }
      return { ok: true, json: async () => url.includes("system_template_bundles") ? [bundle] : variants };
    };
    try {
      await run({}, { env, fetchImpl });
      expect(patches).toHaveLength(0);
      const output = await run({ apply: true, project: "sentinel", backup }, { env, fetchImpl });
      expect(output).toContain("채울 것: 1건");
      expect(Object.keys(patches[0]).sort()).toEqual(["role_draft", "role_draft_schema", "role_draft_sigs", "role_draft_built_by", "role_draft_updated_at"].sort());
      expect(await run({ verify: true }, { env, fetchImpl })).toContain("실패: 0건");
      expect(await run({}, { env, fetchImpl })).toContain("이미 fresh라 건너뜀: 1건");
      expect(patches).toHaveLength(1);
      for (const text of [output, readFileSync(backup, "utf8")]) {
        expect(text).not.toContain(env.NEXT_PUBLIC_SUPABASE_URL);
        expect(text).not.toContain(env.SUPABASE_SECRET_KEY);
      }
      await run({ restore: backup, project: "sentinel" }, { env, fetchImpl });
      expect(bundle).toEqual(original);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
  it("does not write variants or read environment files", () => {
    const source = readFileSync("scripts/backfill-system-template-role-drafts.mjs", "utf8");
    expect(source).not.toMatch(/system_template_variants[^\n]*PATCH/);
    expect(source).not.toMatch(/["'`/]\.env|dotenv/);
  });
});
