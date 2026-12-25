import { EventEmitter } from "node:events";
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { execute, maxWarnings, runAll, runChecks, scriptArgs } from "./run-checks.mjs";

function fakeChild() {
  const child = new EventEmitter();
  child.stdout = new EventEmitter();
  child.stderr = new EventEmitter();
  child.kill = vi.fn(() => child.emit("close", null));
  return child;
}

describe("run-checks", () => {
  it("동시 실행 수를 지키고, 실패가 있어도 나머지를 끝까지 돌리며 순서대로 결과를 낸다", async () => {
    let active = 0;
    let peak = 0;
    const results = await runAll([1, 2, 3, 4, 5], 2, async (job) => {
      peak = Math.max(peak, ++active);
      await new Promise((resolve) => setTimeout(resolve, 5));
      active--;
      return job !== 2;
    });
    expect(peak).toBe(2);
    expect(results).toEqual([true, false, true, true, true]);
  });

  it("종료 코드로 성패를 가르고 실패한 검사의 출력만 보여 준다", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    try {
      expect(await execute({ name: "ok", args: ["-e", "console.log('조용히')"] })).toBe(true);
      expect(await execute({ name: "bad", args: ["-e", "console.error('이유'); process.exit(3)"] })).toBe(false);
      const printed = log.mock.calls.flat().join("\n");
      expect(printed).toContain("이유");
      expect(printed).not.toContain("조용히");
    } finally {
      log.mockRestore();
    }
  });

  it("셸 문법이 섞인 script는 잘못 나눠 실행하지 않고 거부한다", () => {
    expect(scriptArgs({ a: "node scripts/a.mjs --check" }, "a")).toEqual(["scripts/a.mjs", "--check"]);
    expect(() => scriptArgs({ a: "node a.mjs && node b.mjs" }, "a")).toThrow();
    expect(() => scriptArgs({}, "a")).toThrow();
  });

  it("error 뒤에 close가 와도 실패를 한 번만 보고한다", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    try {
      const child = fakeChild();
      const active = new Set();
      const result = execute({ name: "bad", args: [] }, active, () => child);
      child.emit("error", new Error("spawn failed"));
      child.emit("close", 1);
      expect(await result).toBe(false);
      expect(active.size).toBe(0);
      expect(log.mock.calls.flat().filter((line) => line.startsWith("실패 bad"))).toHaveLength(1);
    } finally {
      log.mockRestore();
    }
  });

  it.each([["SIGINT", 130], ["SIGTERM", 143]])("%s 수신 시 실행 중인 검사만 종료하고 대기 작업을 건너뛴다", async (signal, code) => {
    const signals = new EventEmitter();
    const launch = vi.fn(fakeChild);
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    try {
      const result = runChecks(Array(6).fill({ name: "job", args: [] }), signals, launch);
      const children = launch.mock.results.map(({ value }) => value);
      children[0].emit("close", 0);
      signals.emit(signal);
      expect(await result).toBe(code);
      expect(launch).toHaveBeenCalledTimes(4);
      expect(children[0].kill).not.toHaveBeenCalled();
      for (const child of children.slice(1)) expect(child.kill).toHaveBeenCalledTimes(1);
      expect(signals.eventNames()).toEqual([]);
    } finally {
      log.mockRestore();
    }
  });

  it("주석을 제외한 실행 행이 정확히 하나여야 한다", () => {
    const line = "  run: npx eslint . --max-warnings 0";
    expect(maxWarnings("# run: npx eslint . --max-warnings 42\r\n" + line + " # limit\r\n")).toBe("0");
    expect(() => maxWarnings("# " + line)).toThrow("0개");
    expect(() => maxWarnings(line + "\n" + line)).toThrow("2개");
  });

  it("실제 ci.yml에서 경고 기준을 읽는다", () => {
    expect(Number(maxWarnings(readFileSync(".github/workflows/ci.yml", "utf8")))).toBeGreaterThanOrEqual(0);
    expect(() => maxWarnings("npm run lint")).toThrow();
  });
});
