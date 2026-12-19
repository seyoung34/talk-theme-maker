import { expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ save:vi.fn(), fetch:vi.fn(), rpc:vi.fn() }));
vi.mock("@/lib/theme/server/aiGenerationHistory", () => ({ historyBestEffort: (action: () => Promise<unknown>) => action(), saveHistoryManifest:mocks.save }));
vi.mock("@/lib/theme/server/aiEngineProxy", () => ({ getEngineConfig: () => ({ baseUrl:"https://engine.test" }), fetchEngine:mocks.fetch, getEngineHeaders: async () => ({}), readEngineJson: (response:Response) => response.json() }));
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: () => ({ rpc:mocks.rpc }) }));
import { settleGenerationStatus, type GenerationJob } from "./generationCredits";
it("writes history only on completion, never on repeated progress polls", async () => {
  const job: GenerationJob = { id:"job",user_id:"owner",kind:"generate",parent_job_id:null,engine_job_id:"engine",status:"running",credit_cost:2 };
  const manifest = { revision:3,plan:{ titleKo:"제목" } };
  for (let i=0;i<3;i++) await settleGenerationStatus(job,{ status:"running",manifest });
  expect(mocks.save).not.toHaveBeenCalled(); expect(mocks.fetch).not.toHaveBeenCalled();
  mocks.rpc.mockResolvedValue({ data:{ id:job.id },error:null });
  mocks.fetch.mockResolvedValue(Response.json(manifest));
  await settleGenerationStatus(job,{ status:"done",done:true });
  expect(mocks.save).toHaveBeenCalledExactlyOnceWith(job,manifest);
  expect(mocks.fetch).toHaveBeenCalledTimes(1);
});
