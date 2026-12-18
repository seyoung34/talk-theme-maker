import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
const download = vi.hoisted(() => vi.fn());
vi.mock("@/lib/theme/engineResult/client", () => ({ downloadAiJobResult:download }));
import { useAiHistoryResume } from "./useAiHistoryResume";
afterEach(() => { vi.unstubAllGlobals(); window.history.replaceState({},"","/"); vi.clearAllMocks(); });
it("restores server concept and user thread through the existing apply path", async () => {
  window.history.replaceState({},"","/edit?aiJob=engine");
  const thread = [{ id:"r1",at:"2026-12-19T00:00:00Z",kind:"user",text:"배경 수정" }];
  vi.stubGlobal("fetch",vi.fn().mockResolvedValue(Response.json({ engineJobId:"engine",concept:"처음 요청",thread })));
  const manifest = { revision:3 }; const files = new Map();
  download.mockResolvedValue({ manifest,files });
  const apply = vi.fn().mockResolvedValue({ ok:true });
  renderHook(() => useAiHistoryResume({ ready:true,apply,notice:vi.fn() }));
  await waitFor(() => expect(apply).toHaveBeenCalledWith(manifest,files,{ prompt:"처음 요청",thread }));
});
it("keeps the editor intact when the job was deleted", async () => {
  window.history.replaceState({},"","/edit?aiJob=engine");
  vi.stubGlobal("fetch",vi.fn().mockResolvedValue(Response.json({ engineJobId:"engine",cleanupState:"deleted" })));
  const apply = vi.fn(); const notice = vi.fn();
  renderHook(() => useAiHistoryResume({ ready:true,apply,notice }));
  await waitFor(() => expect(notice).toHaveBeenCalled());
  expect(apply).not.toHaveBeenCalled(); expect(download).not.toHaveBeenCalled();
});
