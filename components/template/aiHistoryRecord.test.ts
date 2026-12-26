// @vitest-environment happy-dom
import { beforeEach, expect, it, vi } from "vitest";
import type { AiHistoryDto } from "@/lib/theme/server/aiGenerationHistory";
import { clearThumbnails } from "@/lib/theme/preview/thumbnailStore";

const downloadAiJobResult = vi.hoisted(() => vi.fn(async () => ({ manifest: {}, files: new Map() })));
const generateSystemTemplateThumbnail = vi.hoisted(() => vi.fn(async () => new Blob(["baked"])));
vi.mock("@/lib/theme/engineResult/client", () => ({ downloadAiJobResult }));
vi.mock("@/lib/theme/engineResult/applyToEditor", () => ({ assembleEngineResultForEditor: async () => ({ ok: true, roleDraft: {}, platformView: { uploads: {}, colors: {}, candidateSelections: {} } }) }));
vi.mock("@/lib/theme/systemTemplates/thumbnail", () => ({ generateSystemTemplateThumbnail }));
import { getAiHistoryThumbnailSource, openAiHistoryRecord } from "./aiHistoryRecord";

const item = (id: string, latestRevision = 1) => ({ jobId: id, engineJobId: `engine-${id}`, latestRevision, createdAt: "", updatedAt: "" }) as AiHistoryDto;
const { signal } = new AbortController();

beforeEach(async () => { await clearThumbnails("account"); vi.clearAllMocks(); });

it("직전에 연 결과는 다시 조립하지 않고, 네 번째부터 오래된 것을 버린다", async () => {
  const first = await openAiHistoryRecord(item("a"), "ios");
  expect(downloadAiJobResult).toHaveBeenCalledWith("engine-a", expect.objectContaining({ proxyOnly: true }));
  expect(await openAiHistoryRecord(item("a"), "ios")).toBe(first);
  expect(downloadAiJobResult).toHaveBeenCalledTimes(1);
  for (const id of ["b", "c", "d", "a"]) await openAiHistoryRecord(item(id), "ios");
  expect(downloadAiJobResult).toHaveBeenCalledTimes(5);
});

it("로그아웃하면 들고 있던 결과를 쓰지 않는다", async () => {
  await openAiHistoryRecord(item("a"), "ios");
  await clearThumbnails("account");
  await openAiHistoryRecord(item("a"), "ios");
  expect(downloadAiJobResult).toHaveBeenCalledTimes(2);
});

it("받지 못한 결과는 남기지 않아 다시 열 수 있다", async () => {
  downloadAiJobResult.mockRejectedValueOnce(new Error("offline"));
  await expect(openAiHistoryRecord(item("a"), "ios")).rejects.toThrow("offline");
  await expect(openAiHistoryRecord(item("a"), "ios")).resolves.toBeTruthy();
});

it("썸네일은 작업·결과 버전·플랫폼마다 저장한다", async () => {
  await getAiHistoryThumbnailSource(item("a"), "ios").bake(signal);
  expect(downloadAiJobResult).toHaveBeenCalledWith("engine-a", expect.objectContaining({ proxyOnly: true, signal }));
  expect(await (await getAiHistoryThumbnailSource(item("a"), "ios").read())?.text()).toBe("baked");
  expect(await getAiHistoryThumbnailSource(item("a", 2), "ios").read()).toBeUndefined();
  expect(await getAiHistoryThumbnailSource(item("a"), "android").read()).toBeUndefined();
});
