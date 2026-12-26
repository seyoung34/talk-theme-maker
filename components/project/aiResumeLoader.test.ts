import { afterEach, beforeEach, expect, it, vi } from "vitest";

const downloadAiJobResult = vi.hoisted(() => vi.fn());
const auth = vi.hoisted(() => ({ change: undefined as undefined | (() => void) }));
vi.mock("@/lib/theme/engineResult/client", () => ({ downloadAiJobResult }));
vi.mock("@/components/project/templateStartHandoff", () => ({ watchAuthChange: (onChange: () => void) => { auth.change = onChange; return () => { auth.change = undefined; }; } }));
import { aiResumePreloadTtlMs, discardAiResumePreload, openAiResume, preloadAiResume } from "./aiResumeLoader";

type Options = { signal: AbortSignal; beforeFiles: () => Promise<unknown>; onFile?: (arrival: unknown) => void };
const result = { manifest: {}, files: new Map(), changes: null };
const open = (signal = new AbortController().signal, onFile?: () => void) => openAiResume("job", { signal, platform: "ios", onFile });

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ engineJobId: "job", concept: "고양이" })));
  downloadAiJobResult.mockReset().mockImplementation(async (_id: string, { beforeFiles, onFile }: Options) => { await beforeFiles(); onFile?.("a"); return result; });
});
afterEach(() => { discardAiResumePreload(); vi.useRealTimers(); vi.unstubAllGlobals(); });

it("미리 받은 결과를 한 번만 이어 쓰고, 먼저 도착한 파일도 알린다", async () => {
  preloadAiResume("job", "ios");
  preloadAiResume("job", "ios");
  await vi.waitFor(() => expect(downloadAiJobResult).toHaveBeenCalledTimes(1));
  await new Promise((resolve) => setTimeout(resolve, 5));
  const onFile = vi.fn();
  expect((await open(undefined, onFile)).result).toBe(result);
  expect(onFile).toHaveBeenCalledWith("a");
  expect(downloadAiJobResult).toHaveBeenCalledTimes(1);
  await open();
  expect(downloadAiJobResult).toHaveBeenCalledTimes(2);
});

it("다른 작업이나 플랫폼이면 새로 받는다", async () => {
  preloadAiResume("job", "android");
  await open();
  expect(downloadAiJobResult).toHaveBeenCalledTimes(2);
});

it("미리 받기가 실패하면 처음부터 다시 받는다", async () => {
  downloadAiJobResult.mockRejectedValueOnce(new Error("offline"));
  preloadAiResume("job", "ios");
  expect((await open()).result).toBe(result);
});

it.each([
  ["버리면", () => discardAiResumePreload()],
  ["계정이 바뀌면", () => auth.change!()],
  ["오래 기다리면", () => vi.advanceTimersByTime(aiResumePreloadTtlMs)],
])("%s 받던 것을 멈추고 이어 주지 않는다", async (_name, end) => {
  vi.useFakeTimers();
  downloadAiJobResult.mockImplementationOnce(() => new Promise(() => {}));
  preloadAiResume("job", "ios");
  const { signal } = downloadAiJobResult.mock.calls[0][1] as Options;
  end();
  expect(signal.aborted).toBe(true);
  vi.useRealTimers();
  expect((await open()).result).toBe(result);
  expect(downloadAiJobResult).toHaveBeenCalledTimes(2);
});

it("이어받은 뒤 편집기가 취소하면 받기도 멈춘다", async () => {
  downloadAiJobResult.mockImplementationOnce((_id: string, { signal }: Options) => new Promise((_, reject) => signal.addEventListener("abort", () => reject(new Error("aborted")))));
  preloadAiResume("job", "ios");
  const controller = new AbortController();
  const opened = open(controller.signal);
  controller.abort();
  await expect(opened).rejects.toThrow();
  expect(downloadAiJobResult).toHaveBeenCalledTimes(1);
});
