import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { AiFollowupSection } from "./AiFollowupSection";
import type { UseAiJobReturn, AiRevisionPhase } from "../hooks/useAiJob";
import { createEmptyRoleDraft } from "@/lib/theme/role/projection";
vi.mock("@/lib/theme/engineResult/applyToEditor", () => ({ assembleEngineRevisionForEditor: async () => ({ ok: true, appliedRoles: [], keptUserRoles: ["main_header_color"], platformView: {}, summary: {} }) }));
afterEach(cleanup);
const ai = { schema: 1 as const, jobId: "j", appliedRevision: 1, baseline: {}, appliedAt: "2026-12-19T00:00:00Z" };
function props(phase: AiRevisionPhase) {
 const resumeRevision = vi.fn();
 return { analyticsVisible: false, ai, current: createEmptyRoleDraft(), platform: "android" as const, templateId: "basic" as const, aiJob: { revisionPhase: phase, resumeRevision, retryRevision: vi.fn(), config: null } as unknown as UseAiJobReturn, applying: false, onPreview: vi.fn(), onApply: vi.fn(), onEditRequest: vi.fn(), onDirectEdit: vi.fn() };
}
it("automatically restores a paid staged comparison with its original cursor and charge", async () => {
 const p = props({ phase: "idle" });
 render(<AiFollowupSection {...p} ai={{ ...ai, stagedRevisionId: "r", stagedSince: 1, revisionCharges: { r: 1 } }} />);
 await waitFor(() => expect(p.aiJob.resumeRevision).toHaveBeenCalledWith("j", "r", 1, 1));
});
it("reopens the dismissed comparison and keeps later diffs after its revision", () => {
 const p = props({ phase: "idle" });
 render(<AiFollowupSection {...p} ai={{ ...ai, dismissedRevision: { id: "old", revision: 3, since: 1, slotIds: ["old-slot"] } }} />);
 fireEvent.click(screen.getByRole("button", { name: "지난 수정 결과 다시 보기" }));
 expect(p.aiJob.resumeRevision).toHaveBeenCalledWith("j", "old", 1, undefined);
 expect(p.aiJob.resumeRevision).toHaveBeenCalledTimes(1);
});
it("labels dryRun honestly and keeps failure actions inside editing", () => {
 const p = props({ phase: "asking" });
 const view = render(<AiFollowupSection {...p} />);
 expect(screen.getByText("요청을 확인하고 있어요")).toBeInTheDocument();
 view.rerender(<AiFollowupSection {...props({ phase: "failed", message: "일시 오류" })} />);
 expect(screen.getByRole("button", { name: "다시 시도" })).toHaveAttribute("type", "button");
 expect(screen.getByRole("button", { name: "직접 편집" })).toHaveAttribute("type", "button");
 expect(screen.queryByText("템플릿 둘러보기")).toBeNull();
});
it("never resumes disabled revisions", () => {
 const p = props({ phase: "idle" });
 render(<AiFollowupSection {...p} ai={{ ...ai, pendingRevisionId: "r", revisionDisabled: true }} />);
 expect(p.aiJob.resumeRevision).not.toHaveBeenCalled();
 expect(screen.getByText(/직접 편집과 대화 기록은 유지/)).toBeInTheDocument();
});
it("clears the overwrite opt-in when another staged revision replaces the current one", async () => {
 const staged = (id: string) => ({ phase: "staged" as const, staged: { jobId: "j", since: 1, files: new Map(), changedSlotIds: [], manifest: { revision: 2 }, revision: { id, noticesKo: [], failures: [], state: "succeeded" } } as unknown as Extract<AiRevisionPhase, { phase: "staged" }>["staged"] });
 const p = props(staged("a"));
 const view = render(<AiFollowupSection {...p} />);
 const checkbox = await screen.findByRole("checkbox", { name: "직접 고친 부분도 새 결과로 바꾸기" });
 fireEvent.click(checkbox);
 expect(checkbox).toBeChecked();
 view.rerender(<AiFollowupSection {...p} aiJob={{ ...p.aiJob, revisionPhase: staged("b") }} />);
 expect(await screen.findByRole("checkbox", { name: "직접 고친 부분도 새 결과로 바꾸기" })).not.toBeChecked();
});
