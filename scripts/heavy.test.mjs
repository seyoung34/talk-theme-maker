// @vitest-environment node
import { EventEmitter, once } from "node:events";
import net from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { invocation, runCommand, readOwner, tryAcquire, waitForGroupExit, waitForTurn } from "./heavy.mjs";

const open = [];
const track = (server) => (server && open.push(server), server);
afterEach(async () => {
  await Promise.all(open.splice(0).map((server) => new Promise((resolve) => server.close(resolve))));
});
const freePort = () =>
  new Promise((resolve) => {
    const probe = net.createServer().listen(0, "127.0.0.1", () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
const owner = { pid: 1, cwd: "C:/a", command: "npm test" };

describe("heavy 대기열", () => {
  it("두 번째 요청은 잠금을 얻지 못하고 주인을 읽는다", async () => {
    const port = await freePort();
    expect(track(await tryAcquire(port, owner))).not.toBeNull();
    expect(await tryAcquire(port, owner)).toBeNull();
    expect(await readOwner(port)).toMatchObject({ state: "held", pid: 1, command: "npm test" });
  });

  it("앞 작업이 끝나면 차례를 받는다", async () => {
    const port = await freePort();
    const first = await tryAcquire(port, owner);
    let done = false;
    const second = waitForTurn({ port, owner, maxWaitMs: 5_000, pollMs: 10, log: () => {} }).then((server) => ((done = true), track(server)));
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(done).toBe(false);
    first.close();
    expect(await second).not.toBeNull();
  });

  it("기다리다 한도를 넘기면 실행하지 않고 실패한다", async () => {
    const port = await freePort();
    track(await tryAcquire(port, owner));
    await expect(waitForTurn({ port, owner, maxWaitMs: 30, pollMs: 10, log: () => {} })).rejects.toThrow("차례가 오지 않아");
  });

  it("passes literal arguments without shell expansion", async () => {
    const literal = '%PATH% "$HOME" & spaces';
    expect(invocation(["npm", "test", literal], "npm-cli.js")).toEqual([process.execPath, "npm-cli.js", "test", literal]);
    expect(await runCommand([process.execPath, "-e", "process.exit(process.argv[1] === " + JSON.stringify(literal) + " ? 0 : 2)", literal])).toBe(0);
  });

  it("keeps probing the POSIX group until the last member exits", async () => {
    const calls = [];
    await waitForGroupExit(123, (group, signal) => {
      calls.push([group, signal]);
      if (calls.length === 3) throw Object.assign(new Error("gone"), { code: "ESRCH" });
    });
    expect(calls).toEqual([[-123, 0], [-123, 0], [-123, 0]]);
  });

  it.each(["SIGINT", "SIGTERM"])("releases the grandchild's port before returning on %s", async (signal) => {
    const signals = new EventEmitter();
    // Have the grandchild announce its bound port. Probing the listener directly
    // races startup and leaves an accepted TCP connection on the port under test.
    const ready = track(net.createServer().listen(0, "127.0.0.1"));
    await once(ready, "listening");
    const listener = `
      const net = require("node:net");
      const server = net.createServer().listen(0, "127.0.0.1", () => {
        net.connect(${ready.address().port}, "127.0.0.1").end(String(server.address().port));
      });
      setTimeout(() => process.exit(), 10000);
    `;
    const parent = `require("node:child_process").spawn(process.execPath, ["-e", ${JSON.stringify(listener)}])`;
    const running = runCommand([process.execPath, "-e", parent], signals);
    let port;
    try {
      const [socket] = await once(ready, "connection", { signal: AbortSignal.timeout(8000) });
      let data = "";
      for await (const chunk of socket) data += chunk;
      port = Number(data);
      expect(port).toBeGreaterThan(0);
    } finally {
      signals.emit(signal);
      expect(await running).toBe(1);
    }
    // No retry here: a queued command must be able to bind immediately.
    expect(track(await tryAcquire(port, owner))).not.toBeNull();
    expect(signals.listenerCount(signal)).toBe(0);
  }, 15000);

  it.each([1, 20000])("bounds continuous input (%i bytes)", async (size) => {
    const other = track(net.createServer((socket) => {
      socket.on("error", () => {});
      const interval = setInterval(() => socket.write(Buffer.alloc(size)), 5);
      socket.on("close", () => clearInterval(interval));
    }));
    await new Promise((resolve) => other.listen(0, "127.0.0.1", resolve));
    expect(await readOwner(other.address().port, size === 1 ? 50 : 10000)).toEqual({ state: "foreign" });
  });

  it("requires opt-in for an unrelated listener", async () => {
    const port = await freePort();
    const other = net.createServer((socket) => socket.end("not ours"));
    await new Promise((resolve) => other.listen(port, "127.0.0.1", resolve));
    track(other);
    await expect(waitForTurn({ port, owner, maxWaitMs: 5_000, pollMs: 5 })).rejects.toThrow("충돌");
    expect(await waitForTurn({ port, owner, allowUnlocked: true, maxWaitMs: 5_000, pollMs: 5, log: () => {} })).toBeNull();
  });
});
