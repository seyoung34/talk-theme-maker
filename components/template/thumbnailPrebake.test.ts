// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createInitialThemeDraft } from "@/lib/theme/project/draft";
import type { EditorAutosaveDraft } from "@/lib/theme/project/autosaveDraft";
import { deleteThumbnail } from "@/lib/theme/preview/thumbnailStore";

const bakeUserTemplateThumbnail = vi.hoisted(() => vi.fn(async () => null));
vi.mock("./userTemplateCardThumbnail", () => ({ bakeUserTemplateThumbnail }));
import { autosavePrebakeDelayMs, prebakeAutosave } from "./thumbnailPrebake";

const draft = (updatedAt: number, overrides: Partial<EditorAutosaveDraft> = {}) => ({
  id: "editor-autosave:user", version: 1, mode: "user", createdAt: 1, updatedAt, expiresAt: 0,
  source: { templateId: "basic", platform: "android", templateName: "작업" },
  editor: { activeSection: "main", activeGroup: "background" },
  draft: createInitialThemeDraft("android", "basic"),
  ...overrides,
}) as EditorAutosaveDraft;
const settle = async () => {
  await vi.advanceTimersByTimeAsync(autosavePrebakeDelayMs + 500);
  vi.useRealTimers();
  await new Promise((resolve) => setTimeout(resolve, 50));
};

beforeEach(() => { vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] }); vi.stubGlobal("requestIdleCallback", undefined); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.clearAllMocks(); });

it("이어지는 자동 저장은 마지막 저장본만 한 번 굽는다", async () => {
  prebakeAutosave(draft(1));
  await vi.advanceTimersByTimeAsync(autosavePrebakeDelayMs - 100);
  prebakeAutosave(draft(2));
  await settle();
  expect(bakeUserTemplateThumbnail).toHaveBeenCalledTimes(1);
  expect(bakeUserTemplateThumbnail).toHaveBeenCalledWith(expect.objectContaining({ updatedAt: 2 }), expect.anything(), {});
});

it("기다리는 사이 최근 작업이 지워지면 굽지 않는다", async () => {
  prebakeAutosave(draft(3));
  void deleteThumbnail("local", "editor-autosave:user");
  await settle();
  expect(bakeUserTemplateThumbnail).not.toHaveBeenCalled();
});

it("관리자 초안과, 원격 이미지를 아직 받지 않은 초안은 굽지 않는다", async () => {
  prebakeAutosave(draft(4, { mode: "admin" }));
  prebakeAutosave(draft(5, { draft: { ...createInitialThemeDraft("android", "basic"), remoteUploadRefs: { slot: [{ id: "r", fileName: "r.png", mimeType: "image/png", size: 1 }] } } }));
  await settle();
  expect(bakeUserTemplateThumbnail).not.toHaveBeenCalled();
});
