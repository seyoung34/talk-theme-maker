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
import { spawn, spawnSync } from "node:child_process";
import net from "node:net";
import { setTimeout as delay } from "node:timers/promises";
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
export function readOwner(port, timeoutMs = 2_000) {
  return new Promise((resolve) => {
    const chunks = [];
    let bytes = 0;
    const socket = net.connect({ port, host: "127.0.0.1" });
    const rejectPeer = () => {
      socket.destroy();
      resolve({ state: "foreign" });
    };
    const timer = setTimeout(rejectPeer, timeoutMs);
    socket.once("close", () => clearTimeout(timer));
    socket.on("data", (chunk) => {
      bytes += chunk.length;
      if (bytes > 16_384) return rejectPeer();
      chunks.push(chunk);
    });
    socket.on("error", (error) => resolve({ state: error.code === "ECONNREFUSED" || error.code === "ECONNRESET" ? "gone" : "foreign" }));
    socket.on("end", () => {
      try {
        const owner = JSON.parse(Buffer.concat(chunks).toString());
        resolve(owner.signature === SIGNATURE ? { ...owner, state: "held" } : { state: "foreign" });
      } catch {
        resolve({ state: "foreign" });
      }
    });
  });
}

/** 차례가 올 때까지 기다린다. 충돌 시 TALKTHEME_HEAVY_ALLOW_UNLOCKED=1로만 우회한다. */
export async function waitForTurn({ port, owner, maxWaitMs, pollMs = 1_000, allowUnlocked = false, log = console.error }) {
  const deadline = Date.now() + maxWaitMs;
  let announced = "";
  let foreign = 0;
  while (Date.now() < deadline) {
    const server = await tryAcquire(port, owner);
    if (server) return server;
    const current = await readOwner(port, Math.min(2_000, deadline - Date.now()));
    if (Date.now() >= deadline) break;
    // 응답 지연 한 번을 다른 프로그램으로 단정하지 않는다.
    foreign = current.state === "foreign" ? foreign + 1 : 0;
    if (foreign >= 3) {
      if (!allowUnlocked) throw new Error(`[heavy] 포트 ${port} 충돌로 실행하지 않았습니다.`);
      log(`[heavy] 포트 ${port}를 다른 프로그램이 쓰고 있어 대기열 없이 실행합니다.`);
      return null;
    }
    const key = `${current.pid}`;
    if (current.state === "held" && key !== announced) {
      announced = key;
      log(`[heavy] 대기 중: PID ${current.pid} "${current.command}" (${current.cwd})`);
    }
    await new Promise((resolve) => setTimeout(resolve, Math.min(pollMs, deadline - Date.now())));
  }
  throw new Error(`[heavy] ${Math.round(maxWaitMs / 60_000)}분 동안 차례가 오지 않아 실행하지 않았습니다.`);
}

export function invocation([file, ...args], npmPath = process.env.npm_execpath) {
  if (/^npm(?:\.cmd)?$/i.test(file) && npmPath) return [process.execPath, npmPath, ...args];
  return [file, ...args];
}

// The group leader can close before the kernel has released grandchildren's sockets.
export async function waitForGroupExit(pid, probe = process.kill) {
  const started = Date.now();
  for (;;) {
    try {
      probe(-pid, 0);
    } catch (error) {
      if (error.code === "ESRCH") return;
      throw error;
    }
    if (Date.now() - started >= 250) {
      // Container PID 1 may never reap orphans. Zombies no longer hold descriptors.
      const ps = spawnSync("ps", ["-A", "-o", "pgid=,stat="], { encoding: "utf8" });
      if (ps.status === 0) {
        const members = ps.stdout.trim().split("\n").map((row) => row.trim().split(/\s+/))
          .filter(([group]) => Number(group) === pid);
        if (members.length && members.every(([, state]) => state?.startsWith("Z"))) return;
      }
      await delay(250);
    } else {
      await delay(10);
    }
  }
}

export async function runCommand(command, signals = process) {
  const [file, ...args] = invocation(command);
  const windows = process.platform === "win32";
  const child = spawn(file, args, {
    // Isolate the tree from console Ctrl+C so its root survives until taskkill.
    detached: true, windowsHide: true, shell: false, stdio: "inherit",
    env: { ...process.env, TALKTHEME_HEAVY_HELD: "1" },
  });
  let interrupted = false;
  const stop = () => {
    if (interrupted || !child.pid) return;
    interrupted = true;
    // Wait synchronously so the child's exit event cannot release the lock mid-kill.
    if (windows) {
      const result = spawnSync("taskkill.exe", ["/PID", String(child.pid), "/T", "/F"], { windowsHide: true });
      if (result.status !== 0) {
        console.error("[heavy] taskkill failed, waiting for child exit");
        interrupted = false;
      }
    } else {
      try {
        process.kill(-child.pid, "SIGKILL");
      } catch (error) {
        if (error.code !== "ESRCH") console.error(error.message);
      }
    }
  };
  signals.on("SIGINT", stop);
  signals.on("SIGTERM", stop);
  try {
    const result = await new Promise((resolve, reject) => {
      child.once("error", reject);
      child.once("close", (code) => resolve(interrupted ? 1 : (code ?? 1)));
    });
    if (interrupted && !windows) await waitForGroupExit(child.pid);
    return result;
  } finally {
    signals.off("SIGINT", stop);
    signals.off("SIGTERM", stop);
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
        allowUnlocked: process.env.TALKTHEME_HEAVY_ALLOW_UNLOCKED === "1",
        maxWaitMs: 30 * 60_000,
      });
  try {
    return await runCommand(command);
  } finally {
    server?.close();
  }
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
