import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { execute, maxWarnings, runAll, scriptArgs } from "./run-checks.mjs";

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

  it("실제 ci.yml에서 경고 기준을 읽는다", () => {
    expect(Number(maxWarnings(readFileSync(".github/workflows/ci.yml", "utf8")))).toBeGreaterThanOrEqual(0);
    expect(() => maxWarnings("npm run lint")).toThrow();
  });
});
