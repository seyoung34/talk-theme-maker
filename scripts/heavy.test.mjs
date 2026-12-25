// @vitest-environment node
import net from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { readOwner, tryAcquire, waitForTurn } from "./heavy.mjs";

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

  it("다른 프로그램이 포트를 쓰면 막히지 않는다", async () => {
    const port = await freePort();
    const other = net.createServer((socket) => socket.end("not ours"));
    await new Promise((resolve) => other.listen(port, "127.0.0.1", resolve));
    track(other);
    expect(await waitForTurn({ port, owner, maxWaitMs: 5_000, pollMs: 5, log: () => {} })).toBeNull();
  });
});
