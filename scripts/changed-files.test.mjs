import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import provider, { includeFileReaders } from "./changed-files.mjs";

const css = "app/tool-ui.css";
const drawer = "components/project/ProjectSectionRail.drawer.test.tsx";
const select = (...files) => includeFileReaders(files, () => {});

it("keeps CSS and adds its reader without an import", () => {
  expect(select(css)).toEqual([css, drawer]);
});

it("adds both SQL readers for the shared migration", () => {
  const sql = "supabase/migrations/20261211090000_ai_prompt_templates.sql";
  expect(select(sql)).toEqual([sql, "lib/admin/aiStyles.sql.test.ts", "lib/admin/aiTemplateOrder.sql.test.ts"]);
});

it("preserves import inputs and deduplicates mapped tests", () => {
  expect(select("app/source.ts", css, drawer)).toEqual(["app/source.ts", css, drawer]);
  expect(select("components/template/TemplateCard.tsx")).toContain("components/layout/publicPalette.test.ts");
  expect(select("lib/theme/engineResult/compose/fixtures/factory-golden.json")).toHaveLength(5);
});

it("leaves unmapped and empty selections to Vitest", () => {
  expect(select("README.md")).toEqual(["README.md"]);
  expect(select()).toEqual([]);
});

it("keeps old and new names, deleted paths and untracked Unicode paths", () => {
  const root = mkdtempSync(join(tmpdir(), "changed-files-"));
  const git = (...args) => execFileSync("git", args, { cwd: root });
  try {
    git("init", "-q");
    mkdirSync(join(root, "app"));
    writeFileSync(join(root, css), "body {}");
    writeFileSync(join(root, "wrangler.jsonc"), "{}");
    git("add", ".");
    git("-c", "user.name=Test", "-c", "user.email=test@example.org", "commit", "--no-gpg-sign", "-qm", "base");
    git("mv", css, "app/new.css");
    rmSync(join(root, "wrangler.jsonc"));
    writeFileSync(join(root, "새 파일.ts"), "");
    expect(provider.findChangedFiles({ root, changedSince: "HEAD" })).toEqual(expect.arrayContaining([
      css, drawer, "app/new.css", "wrangler.jsonc", "lib/theme/assetCatalog/rolloutConfig.test.ts", "새 파일.ts",
    ]));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
