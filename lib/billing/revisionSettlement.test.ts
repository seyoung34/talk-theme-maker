import { beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ rpc: vi.fn(), update: vi.fn() }));
vi.mock("@/lib/ops/dispatcher", () => ({ scheduleOpsEvent: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: () => ({ rpc: mocks.rpc, from: () => {
 const q = {update: mocks.update, eq: () => q, is: () => Promise.resolve({error:null})}; mocks.update.mockReturnValue(q); return q;
} }) }));
import { settleRevisionGeneration, type GenerationJob } from "./generationCredits";
const job: GenerationJob = {id:"child",user_id:"u",kind:"revision",parent_job_id:"p",engine_job_id:"p:r",status:"running",credit_cost:1};
beforeEach(() => {vi.clearAllMocks();mocks.rpc.mockResolvedValue({data:{...job,status:"refunded"},error:null});});
it("passes measured revision spend to daily cost settlement", async () => {
 await settleRevisionGeneration(job,{state:"succeeded",perTarget:[{kind:"a",state:"succeeded",costUsd:0.05},{kind:"b",state:"succeeded",costUsd:0.1}]});
 expect(mocks.rpc).toHaveBeenCalledWith("settle_generation_job",expect.objectContaining({p_id:"child",p_cost_usd:0.15000000000000002}));
});
it.each([["failed","ignored"],["succeeded","ignored"]])("fully refunds failed and partial revisions without losing provider costs: %s %s",async (a,b) => {
 await settleRevisionGeneration(job,{state:"partial",perTarget:[{kind:"a",state:a,costUsd:0.02},{kind:"b",state:b,costUsd:0.03}]});
 expect(mocks.update).toHaveBeenCalledWith({cost_usd:0.05});
 expect(mocks.rpc).toHaveBeenCalledWith("refund_generation_job",expect.objectContaining({p_id:"child"}));
 expect(mocks.rpc).not.toHaveBeenCalledWith("settle_generation_job",expect.anything());
});
it("keeps legacy partial responses charged with unknown cost",async()=>{
 await settleRevisionGeneration(job,{state:"partial"});
 expect(mocks.rpc).toHaveBeenCalledWith("settle_generation_job",expect.objectContaining({p_cost_usd:null}));
});
