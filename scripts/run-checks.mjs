// 서로 의존하지 않는 정적 검사를 동시에 돌린다.
//
//   npm run check:all      계약 검사 7개
//   npm run check:static   타입 검사 4개 + 린트 + 계약 검사 7개
//
// **왜 필요한가.** 검사 하나는 1~8초인데 에이전트와 `&&` 체인이 차례로 돌려 합계를 기다렸다.
// 하나가 실패해도 나머지를 끝까지 돌려, 고치고 다시 돌리는 횟수도 줄인다.
// 전체 테스트와 빌드는 메모리를 많이 써서 여기에 넣지 않는다(`npm run heavy`를 쓴다).
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

/** RAM 16GB에서 다른 worktree와 함께 돌아도 버티는 수. tsc와 ESLint가 각각 프로세스 하나를 쓴다. */
const CONCURRENCY = 4;
const CONTRACTS = ["text", "ios-slots", "android-colors", "android-assets", "edge-imports", "ios-export", "admin-asset-domain"];

/** `node a.mjs --b` 형태의 npm script를 인자 배열로 바꾼다. npm을 거치지 않아 검사마다 0.5초를 아낀다. */
export function scriptArgs(scripts, name) {
  const command = scripts[name];
  if (!command?.startsWith("node ") || /[&|;"']/.test(command)) throw new Error(`지원하지 않는 script: ${name}`);
  return command.split(/\s+/).slice(1);
}

/** 경고 기준은 ci.yml 한 곳에서만 관리한다. */
export function maxWarnings(workflow) {
  const pattern = /^[ \t]*(?:-[ \t]+)?run:[ \t]+npx[ \t]+eslint[ \t]+\.[ \t]+--max-warnings[ \t]+(\d+)[ \t]*(?:#.*)?$/gm;
  const matches = [...workflow.matchAll(pattern)];
  if (matches.length !== 1) {
    throw new Error(`ci.yml에 ESLint --max-warnings 실행 행이 1개 필요합니다. 발견한 행은 ${matches.length}개입니다.`);
  }
  return matches[0][1];
}

/** 순서를 지켜 시작하되 동시에 `limit`개까지만 돌린다. 앞 작업이 실패해도 나머지를 계속한다. */
export async function runAll(jobs, limit, run) {
  const results = new Array(jobs.length);
  let next = 0;
  const worker = async () => {
    while (next < jobs.length) {
      const index = next++;
      results[index] = await run(jobs[index]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, jobs.length) }, worker));
  return results;
}

export function execute({ name, args }, children = new Set(), launch = spawn) {
  return new Promise((resolve) => {
    const started = performance.now();
    const chunks = [];
    const child = launch(process.execPath, args, { stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
    children.add(child);
    child.stdout.on("data", (chunk) => chunks.push(chunk));
    child.stderr.on("data", (chunk) => chunks.push(chunk));
    let settled = false;
    const finish = (ok, extra = "") => {
      if (settled) return;
      settled = true;
      children.delete(child);
      const seconds = ((performance.now() - started) / 1000).toFixed(1);
      console.log(`${ok ? "통과" : "실패"} ${name} (${seconds}s)`);
      const output = Buffer.concat(chunks).toString().trim() + extra;
      if (!ok && output) console.log(output);
      resolve(ok);
    };
    child.once("error", (error) => finish(false, error.message));
    child.once("close", (code) => finish(code === 0));
  });
}

function buildJobs(contractsOnly) {
  const { scripts } = JSON.parse(readFileSync("package.json", "utf8"));
  const contracts = CONTRACTS.map((name) => ({ name: `check:${name}`, args: scriptArgs(scripts, `check:${name}`) }));
  if (contractsOnly) return contracts;
  const tsc = "node_modules/typescript/bin/tsc";
  // 오래 걸리는 것부터 시작해야 전체 시간이 짧다.
  return [
    { name: "typecheck", args: [tsc, "--noEmit"] },
    {
      name: "lint",
      args: [
        "node_modules/eslint/bin/eslint.js",
        ...scripts.lint.split(/\s+/).slice(1),
        "--max-warnings",
        maxWarnings(readFileSync(".github/workflows/ci.yml", "utf8")),
      ],
    },
    ...["android-builder", "ios-builder", "runtime-monitor"].map((service) => ({
      name: `typecheck ${service}`,
      args: [tsc, "-p", `services/${service}/tsconfig.json`, "--noEmit"],
    })),
    ...contracts,
  ];
}

export async function runChecks(jobs, signals = process, launch = spawn) {
  const children = new Set();
  let interrupted = 0;
  const stop = (code) => {
    interrupted ||= code;
    for (const child of children) {
      if (!child.killed) child.kill();
    }
  };
  const onInterrupt = () => stop(130);
  const onTerminate = () => stop(143);
  signals.on("SIGINT", onInterrupt);
  signals.on("SIGTERM", onTerminate);
  try {
    const results = await runAll(jobs, CONCURRENCY, (job) => interrupted ? false : execute(job, children, launch));
    if (interrupted) return interrupted;
    const failed = results.filter((ok) => !ok).length;
    console.log(failed ? `${results.length}개 중 ${failed}개 실패` : `${results.length}개 모두 통과`);
    return failed ? 1 : 0;
  } finally {
    signals.off("SIGINT", onInterrupt);
    signals.off("SIGTERM", onTerminate);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = await runChecks(buildJobs(process.argv.includes("--contracts")));
}
