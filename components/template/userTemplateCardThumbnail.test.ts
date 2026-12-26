import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { UserTemplateRecord } from "@/lib/theme/userTemplates";

const generateSystemTemplateThumbnail = vi.fn();
vi.mock("@/lib/theme/systemTemplates/thumbnail", () => ({
  generateSystemTemplateThumbnail: (...args: unknown[]) => generateSystemTemplateThumbnail(...args),
}));

const preparePersonalPreviewUploads = vi.hoisted(() => vi.fn(async (uploads: unknown) => uploads));
vi.mock("./personalPreviewUploads", () => ({ preparePersonalPreviewUploads }));

import { deleteThumbnail } from "@/lib/theme/preview/thumbnailStore";
import { bakeUserTemplateThumbnail, openUserTemplateThumbnail } from "./userTemplateCardThumbnail";

function makeRecord(overrides: Partial<UserTemplateRecord> = {}): UserTemplateRecord {
  return {
    id: "template-1",
    name: "내 템플릿",
    templateId: "base",
    platform: "android",
    createdAt: 1,
    updatedAt: 100,
    colors: {},
    uploads: {},
    candidateSelections: {},
    bubbleEdits: {},
    ...overrides,
  } as UserTemplateRecord;
}

beforeEach(async () => {
  await deleteThumbnail("local", "template-1");
  generateSystemTemplateThumbnail.mockReset();
});

afterEach(() => {
  vi.restoreAllMocks();
});

const bake = (record = makeRecord()) => bakeUserTemplateThumbnail(record, openUserTemplateThumbnail(record));
const read = (record = makeRecord()) => openUserTemplateThumbnail(record).read();

describe("bakeUserTemplateThumbnail", () => {
  it("구운 그림을 저장해 같은 저장본은 다시 굽지 않게 한다", async () => {
    generateSystemTemplateThumbnail.mockResolvedValue(new Blob(["a"]));
    await bake();
    expect(await (await read())?.text()).toBe("a");
    expect(await read(makeRecord({ updatedAt: 200 }))).toBeUndefined();
  });

  it("고른 이미지를 그리지 못한 그림은 보여 주기만 하고 저장하지 않는다", async () => {
    generateSystemTemplateThumbnail.mockImplementation(async (_input, _urls, onMissingImage: () => void) => { onMissingImage(); return new Blob(["partial"]); });
    expect(await (await bake())?.text()).toBe("partial");
    expect(await read()).toBeUndefined();
  });

  it("원격 업로드를 복원하지 못했으면 저장하지 않는다", async () => {
    generateSystemTemplateThumbnail.mockResolvedValue(new Blob(["default"]));
    const record = makeRecord();
    await bakeUserTemplateThumbnail(record, openUserTemplateThumbnail(record), { slot: [{ id: "remote", fileName: "a.png", mimeType: "image/png", size: 1 }] });
    expect(await read()).toBeUndefined();
  });

  it("동시에 요청해도 한 번만 굽는다", async () => {
    generateSystemTemplateThumbnail.mockResolvedValue(new Blob(["a"]));
    const [first, second] = await Promise.all([bake(), bake()]);
    expect(first).toBe(second);
    expect(generateSystemTemplateThumbnail).toHaveBeenCalledTimes(1);
  });

  it("실패는 남기지 않아 다음에 다시 시도한다", async () => {
    generateSystemTemplateThumbnail.mockRejectedValueOnce(new Error("decode failed")).mockResolvedValueOnce(new Blob(["a"]));
    await expect(bake()).rejects.toThrow("decode failed");
    expect(await (await bake())?.text()).toBe("a");
  });
});
