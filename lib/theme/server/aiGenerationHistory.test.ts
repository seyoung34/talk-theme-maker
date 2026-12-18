import { beforeEach, expect, it, vi } from "vitest";
import fixture from "@/lib/theme/engineResult/fixtures/fake-provider-result.json";
const mocks = vi.hoisted(() => ({ update: vi.fn(), eq: vi.fn(), lte: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: () => ({ from: () => mocks }) }));
import { historyDto, saveHistoryManifest, type HistoryRow } from "./aiGenerationHistory";
import type { GenerationJob } from "@/lib/billing/generationCredits";
const job = { id:"job", user_id:"owner" } as GenerationJob;
const backgroundPath = fixture.slots.ios.find(slot => slot.role === "main_background")!.assetPath!;
beforeEach(() => {
  vi.clearAllMocks();
  mocks.update.mockReturnValue(mocks); mocks.eq.mockReturnValue(mocks); mocks.lte.mockResolvedValue({ error:null });
});
it.each(["images/white space.png", "images/고양이.png", ".hidden/image.png"])("preserves summary and revision when thumbnail %s fails the DB path contract", async path => {
  const manifest = JSON.parse(JSON.stringify(fixture).split(backgroundPath).join(path));
  manifest.plan.titleKo = "고양이"; manifest.plan.summaryKo = "사용자용 요약"; manifest.revision = 3;
  await saveHistoryManifest(job,manifest);
  expect(mocks.update).toHaveBeenCalledWith(expect.objectContaining({ title_ko:"고양이", summary_ko:"사용자용 요약", latest_revision:3, thumbnail_path:null }));
  expect(historyDto({ thumbnail_path:path,engine_job_id:fixture.jobId } as HistoryRow,{ status:"settled" }).thumbnailUrl).toBeNull();
});
it("prefers a representative background over an arbitrary first PNG", async () => {
  const manifest = structuredClone(fixture);
  manifest.assets.unshift({ ...manifest.assets.find(asset => asset.mediaType === "image/png")!,path:"arbitrary.png" });
  await saveHistoryManifest(job,manifest);
  expect(mocks.update).toHaveBeenCalledWith(expect.objectContaining({ thumbnail_path:backgroundPath }));
});
