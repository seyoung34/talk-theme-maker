// 다시 만들 수 있는 빌드 산출물만 지워 디스크를 되찾는다.
//
//   npm run clean:build-cache                      무엇을 지울지만 보여 준다
//   npm run clean:build-cache -- --apply           현재 worktree에서 지운다
//   npm run clean:build-cache -- --all-worktrees   모든 worktree를 대상으로 한다 (--apply와 함께 쓸 수 있다)
//
// `.wrangler`(로컬 KV·D1 상태), `tmp`, `node_modules`, `docs`는 대상이 아니다. 다시 만들 수 있다고
// 단정할 수 없거나 다시 받는 비용이 크다.
import { execFileSync } from "node:child_process";
import { existsSync, lstatSync, readdirSync, rmSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

export const TARGETS = [".next/cache", ".open-next", "test-results", "playwright-report", "blob-report"];

/** `git worktree list --porcelain` 출력에서 경로만 읽는다. */
export function parseWorktrees(output) {
  return output.split(/\r?\n/).filter((line) => line.startsWith("worktree ")).map((line) => line.slice("worktree ".length));
}

function sizeOf(target) {
  const stat = lstatSync(target);
  if (!stat.isDirectory()) return stat.size;
  return readdirSync(target).reduce((sum, name) => sum + sizeOf(path.join(target, name)), 0);
}

/** 지울 수 있는 대상만 돌려준다. 링크는 worktree 밖을 가리킬 수 있어 건너뛴다. */
export function findTargets(root) {
  return TARGETS.map((name) => path.join(root, name))
    .filter((target) => existsSync(target))
    .filter((target) => {
      for (let current = target; current !== root; current = path.dirname(current)) {
        if (lstatSync(current).isSymbolicLink()) return false;
      }
      return true;
    })
    .map((target) => ({ target, bytes: sizeOf(target) }));
}

function main(args) {
  const unknown = args.filter((arg) => arg !== "--apply" && arg !== "--all-worktrees");
  if (unknown.length > 0) {
    console.error(`알 수 없는 인자: ${unknown.join(" ")}`);
    return 1;
  }
  const apply = args.includes("--apply");
  const git = (...params) => execFileSync("git", params, { encoding: "utf8" }).trim();
  const roots = args.includes("--all-worktrees")
    ? parseWorktrees(git("worktree", "list", "--porcelain"))
    : [git("rev-parse", "--show-toplevel")];

  let total = 0;
  let failed = false;
  for (const root of roots.map((root) => path.resolve(root)).filter((root) => existsSync(root))) {
    for (const { target, bytes } of findTargets(root)) {
      if (apply) {
        try {
          rmSync(target, { recursive: true, force: true });
        } catch (error) {
          // 실행 중인 서버나 빌드가 파일을 쥐고 있으면 Windows가 거부한다. 나머지는 계속 처리한다.
          console.error(`건너뜀 ${target}: ${error.code ?? error.message}`);
          failed = true;
          continue;
        }
      }
      total += bytes;
      console.log(`${apply ? "삭제" : "대상"} ${(bytes / 1024 ** 2).toFixed(0).padStart(6)} MB  ${target}`);
    }
  }
  console.log(`합계 ${(total / 1024 ** 2).toFixed(0)} MB${apply ? "" : " (미리보기입니다. 지우려면 --apply를 붙이세요)"}`);
  return failed ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exit(main(process.argv.slice(2)));
}
