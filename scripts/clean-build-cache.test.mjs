// @vitest-environment node
import { execFileSync } from "node:child_process";
import { realpathSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { findTargets, isActiveRoot, parseWorktrees } from "./clean-build-cache.mjs";

let root;
beforeEach(() => (root = mkdtempSync(path.join(os.tmpdir(), "clean-build-cache-"))));
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe("빌드 캐시 정리 대상", () => {
  it("재생성 가능한 산출물만 고르고 로컬 상태는 남긴다", () => {
    for (const dir of [".next/cache", ".next/server", ".wrangler", "tmp", "node_modules"]) {
      mkdirSync(path.join(root, dir), { recursive: true });
      writeFileSync(path.join(root, dir, "file"), "1234");
    }
    expect(findTargets(root)).toEqual([{ target: path.join(root, ".next/cache"), bytes: 4 }]);
  });

  it("상위 폴더가 링크면 worktree 밖을 지우지 않도록 건너뛴다", () => {
    mkdirSync(path.join(root, "real/cache"), { recursive: true });
    symlinkSync(path.join(root, "real"), path.join(root, ".next"), "junction");
    expect(findTargets(root)).toEqual([]);
  });

  it("excludes stale worktrees even when their path exists", () => {
    expect(parseWorktrees("worktree a\0HEAD abc\0prunable missing gitdir\0\0worktree b\0HEAD abc\0\0")).toEqual(["b"]);
    expect(parseWorktrees("worktree a\nprunable\n\nworktree b\n")).toEqual(["b"]);
  });

  it("rejects root junctions and unrelated repositories", () => {
    const other = path.join(root, "other");
    const link = path.join(root, "link");
    execFileSync("git", ["init", "-q", other]);
    mkdirSync(path.join(other, "test-results"));
    symlinkSync(other, link, "junction");
    const common = realpathSync(execFileSync("git", ["rev-parse", "--git-common-dir"], { encoding: "utf8" }).trim());
    expect(isActiveRoot(process.cwd(), common)).toBe(true);
    expect(isActiveRoot(other, common)).toBe(false);
    expect(isActiveRoot(link, common)).toBe(false);
    expect(findTargets(link)).toEqual([]);
  });

  it("공백이 있는 worktree 경로를 그대로 읽는다", () => {
    expect(parseWorktrees("worktree C:/VS Code/app\nHEAD abc\n\nworktree C:/orca/b\n")).toEqual(["C:/VS Code/app", "C:/orca/b"]);
  });
});
