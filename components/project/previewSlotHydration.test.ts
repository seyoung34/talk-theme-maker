import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RemoteSlotUploads } from "@/lib/theme/systemTemplates";

const { hydrateUploads, prewarmUploads } = vi.hoisted(() => ({ hydrateUploads: vi.fn(), prewarmUploads: vi.fn() }));
vi.mock("@/lib/theme/systemTemplates", () => ({ systemTemplateRepository: { hydrateUploads, prewarmUploads } }));

import { hydratePreviewSlots, startPreviewSlotHydration } from "@/components/project/previewSlotHydration";

const ref = (id: string) => ({ id, fileName: `${id}.png`, mimeType: "image/png", size: 1, storagePath: `${id}.png` });
const refs: RemoteSlotUploads = { a: [ref("a1")], b: [ref("b1")] };
const uploadsFor = (slotId: string) => ({ [slotId]: [{ id: `${slotId}1`, file: new File([slotId], `${slotId}.png`) }] });

beforeEach(() => {
  hydrateUploads.mockReset().mockImplementation(async (_refs, [slotId]: string[]) => uploadsFor(slotId));
  prewarmUploads.mockReset().mockResolvedValue(undefined);
});

describe("preview slot hydration", () => {
  it("진행 중인 다운로드를 공유하고 누락 슬롯만 새로 받는다", async () => {
    let finish!: (uploads: ReturnType<typeof uploadsFor>) => void;
    hydrateUploads.mockImplementation((_refs, [slotId]: string[]) => slotId === "a" ? new Promise((resolve) => { finish = resolve; }) : Promise.resolve(uploadsFor(slotId)));
    const prepared = startPreviewSlotHydration(refs, ["a"], () => true);
    const onProgress = vi.fn();
    const pending = hydratePreviewSlots(refs, ["a", "b"], onProgress, prepared);
    await vi.waitFor(() => expect(hydrateUploads).toHaveBeenCalledTimes(2));
    const shared = uploadsFor("a");
    finish(shared);
    const result = await pending;
    expect(result.a?.[0].file).toBe(shared.a[0].file);
    expect(Object.keys(result)).toEqual(["a", "b"]);
    expect(hydrateUploads.mock.calls.map(([, slotIds]) => slotIds[0]).sort()).toEqual(["a", "b"]);
    expect(prewarmUploads.mock.calls.map(([, slotIds]) => slotIds)).toEqual([["a"], ["b"]]);
    expect(onProgress).toHaveBeenLastCalledWith(2, 2);
  });

  it("준비가 실패한 슬롯은 저장소에서 다시 받는다", async () => {
    hydrateUploads.mockRejectedValueOnce(new Error("offline"));
    const prepared = startPreviewSlotHydration(refs, ["a"], () => true);
    expect((await hydratePreviewSlots(refs, ["a"], () => {}, prepared)).a).toHaveLength(1);
    expect(hydrateUploads).toHaveBeenCalledTimes(2);
  });

  it("다른 uploadRefs의 준비물은 쓰지 않는다", async () => {
    const prepared = startPreviewSlotHydration(refs, ["a"], () => true);
    await prepared.bySlot.get("a");
    await hydratePreviewSlots({ ...refs }, ["a"], () => {}, prepared);
    expect(hydrateUploads).toHaveBeenCalledTimes(2);
  });

  it("폐기된 준비는 다운로드를 시작하지 않는다", async () => {
    const prepared = startPreviewSlotHydration(refs, ["a"], () => false);
    await expect(prepared.bySlot.get("a")).rejects.toThrow();
    expect(hydrateUploads).not.toHaveBeenCalled();
  });
});
