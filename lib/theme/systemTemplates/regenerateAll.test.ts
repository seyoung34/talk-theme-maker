import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { regenerateSystemTemplatePreviews } from "@/lib/theme/systemTemplates/regenerateAll";

const targets = [
  { id: "a", title: "첫 번째 템플릿" },
  { id: "b", title: "두 번째 템플릿" },
  { id: "c", title: "세 번째 템플릿" },
];

beforeEach(() => { vi.spyOn(console, "error").mockImplementation(() => {}); });
afterEach(() => { vi.restoreAllMocks(); });

describe("regenerateSystemTemplatePreviews", () => {
  it("전부 성공하면 처리 개수를 돌려준다", async () => {
    const regenerate = vi.fn(async () => {});

    await expect(regenerateSystemTemplatePreviews(targets, regenerate)).resolves.toEqual({ total: 3, done: 3, failures: [] });
    expect(regenerate).toHaveBeenCalledTimes(3);
  });

  it("중간에 실패해도 끝까지 진행하고 실패 사유를 모은다", async () => {
    const regenerate = vi.fn(async (id: string) => {
      if (id === "b") throw new Error("Worker exceeded CPU time limit");
      if (id === "c") throw { message: "permission denied" };
    });

    const result = await regenerateSystemTemplatePreviews(targets, regenerate);

    expect(regenerate).toHaveBeenCalledTimes(3);
    expect(result).toEqual({
      total: 3,
      done: 1,
      failures: [
        { target: targets[1], reason: "Worker exceeded CPU time limit" },
        { target: targets[2], reason: "permission denied" },
      ],
    });
  });

  it("실패분만 다시 넘기면 그 대상만 처리한다", async () => {
    let isBroken = true;
    const regenerate = vi.fn(async (id: string) => {
      if (id === "b" && isBroken) throw new Error("upload failed");
    });
    const first = await regenerateSystemTemplatePreviews(targets, regenerate);
    isBroken = false;
    regenerate.mockClear();

    const retry = await regenerateSystemTemplatePreviews(first.failures.map((failure) => failure.target), regenerate);

    expect(regenerate.mock.calls).toEqual([["b"]]);
    expect(retry).toEqual({ total: 1, done: 1, failures: [] });
  });

  it("처리를 시작할 때마다 순번과 이름을 알린다", async () => {
    const onProgress = vi.fn();

    await regenerateSystemTemplatePreviews(targets, async () => {}, onProgress);

    expect(onProgress.mock.calls.map(([progress]) => progress)).toEqual(
      targets.map((target, index) => ({ current: index + 1, total: 3, title: target.title })),
    );
  });

  it("순차로 처리한다", async () => {
    let running = 0;
    let maxConcurrent = 0;

    await regenerateSystemTemplatePreviews(targets, async () => {
      running += 1;
      maxConcurrent = Math.max(maxConcurrent, running);
      await Promise.resolve();
      running -= 1;
    });

    expect(maxConcurrent).toBe(1);
  });
});
