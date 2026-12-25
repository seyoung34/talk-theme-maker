// 무거운 명령을 PC 전체에서 한 번에 하나만 실행한다.
//
//   npm run heavy -- npm test
//   npm run heavy -- npm run build
//
// **왜 필요한가.** worktree가 달라도 CPU·RAM은 하나다. 전체 테스트를 타입 검사나 빌드와 겹쳐 돌리면
// 코드와 무관한 5초 시간 초과가 나고, 원인을 가리느라 같은 검사를 다시 돌리게 된다.
//
// **왜 잠금 파일이 아니라 포트인가.** 프로세스가 강제 종료돼도 OS가 포트를 돌려준다. 잠금 파일은
// 남은 파일을 누가 치울지 정해야 하고, 그 판정이 틀리면 영원히 막히거나 둘이 같이 돈다.
import { spawn } from "node:child_process";
import net from "node:net";
import { pathToFileURL } from "node:url";

export const DEFAULT_PORT = 47631;
const SIGNATURE = "talktheme-heavy";

/** 잠금을 잡으면 server를, 이미 누가 쓰고 있으면 null을 돌려준다. */
export function tryAcquire(port, owner) {
  return new Promise((resolve, reject) => {
    const server = net.createServer((socket) => {
      socket.on("error", () => {});
      socket.end(JSON.stringify({ signature: SIGNATURE, ...owner }));
    });
    server.once("error", (error) => (error.code === "EADDRINUSE" ? resolve(null) : reject(error)));
    server.listen({ port, host: "127.0.0.1", exclusive: true }, () => resolve(server));
  });
}

/** 잠금 주인을 묻는다. 우리 잠금이 아니면 `foreign`, 그 사이 풀렸으면 `gone`. */
export function readOwner(port) {
  return new Promise((resolve) => {
    let body = "";
    const socket = net.connect({ port, host: "127.0.0.1" });
    socket.setTimeout(2_000, () => socket.destroy(new Error("timeout")));
    socket.on("data", (chunk) => (body += chunk));
    socket.on("error", (error) => resolve({ state: error.code === "ECONNREFUSED" || error.code === "ECONNRESET" ? "gone" : "foreign" }));
    socket.on("end", () => {
      try {
        const owner = JSON.parse(body);
        resolve(owner.signature === SIGNATURE ? { state: "held", ...owner } : { state: "foreign" });
      } catch {
        resolve({ state: "foreign" });
      }
    });
  });
}

/** 차례가 올 때까지 기다린다. 다른 프로그램이 포트를 쓰고 있으면 잠금 없이 진행한다(null). */
export async function waitForTurn({ port, owner, maxWaitMs, pollMs = 1_000, log = console.error }) {
  const deadline = Date.now() + maxWaitMs;
  let announced = "";
  let foreign = 0;
  for (;;) {
    const server = await tryAcquire(port, owner);
    if (server) return server;
    const current = await readOwner(port);
    // 응답 지연 한 번을 다른 프로그램으로 단정하지 않는다.
    foreign = current.state === "foreign" ? foreign + 1 : 0;
    if (foreign >= 3) {
      log(`[heavy] 포트 ${port}를 다른 프로그램이 쓰고 있어 대기열 없이 실행합니다.`);
      return null;
    }
    const key = `${current.pid}`;
    if (current.state === "held" && key !== announced) {
      announced = key;
      log(`[heavy] 대기 중: PID ${current.pid} "${current.command}" (${current.cwd})`);
    }
    if (Date.now() >= deadline) throw new Error(`[heavy] ${Math.round(maxWaitMs / 60_000)}분 동안 차례가 오지 않아 실행하지 않았습니다.`);
    await new Promise((resolve) => setTimeout(resolve, pollMs));
  }
}

async function main() {
  const command = process.argv.slice(2);
  if (command.length === 0) {
    console.error("사용법: npm run heavy -- <명령...>");
    return 1;
  }
  // CI는 러너가 격리돼 있고, 중첩 호출은 바깥 명령이 이미 잠금을 갖고 있다.
  const skip = Boolean(process.env.CI) || process.env.TALKTHEME_HEAVY_HELD === "1";
  const server = skip
    ? null
    : await waitForTurn({
        port: Number(process.env.TALKTHEME_HEAVY_PORT ?? DEFAULT_PORT),
        owner: { pid: process.pid, cwd: process.cwd(), command: command.join(" ") },
        maxWaitMs: 30 * 60_000,
      });
  const code = await new Promise((resolve) => {
    // 셸을 거쳐야 Windows에서 npm.cmd를 실행할 수 있다. 공백이나 `&` 같은 셸 문자가 든 인자는 다시 감싼다.
    const line = command.map((part) => (/^[\w@%+=:,./\\-]+$/.test(part) ? part : `"${part}"`)).join(" ");
    const child = spawn(line, { shell: true, stdio: "inherit", env: { ...process.env, TALKTHEME_HEAVY_HELD: "1" } });
    child.on("error", (error) => {
      console.error(error.message);
      resolve(1);
    });
    child.on("exit", (exitCode, signal) => resolve(signal ? 1 : (exitCode ?? 0)));
  });
  server?.close();
  return code;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().then(
    (code) => process.exit(code),
    (error) => {
      console.error(error.message);
      process.exit(75);
    },
  );
}
