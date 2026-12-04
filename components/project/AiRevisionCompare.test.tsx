import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { AiRevisionCompare } from "./AiRevisionCompare";
import { createEmptyRoleDraft } from "@/lib/theme/role/projection";
vi.mock("@/lib/theme/engineResult/applyToEditor", () => ({ assembleEngineRevisionForEditor: () => new Promise(() => {}) }));
afterEach(cleanup);
it("does not allow applying while the comparison is assembling", () => {
  const staged = { manifest: {}, files: new Map(), changedSlotIds: [], revision: { noticesKo: [], failures: [], state: "succeeded" } } as unknown as Parameters<typeof AiRevisionCompare>[0]["staged"];
  const ai = { schema: 1, jobId: "job", appliedRevision: 1, baseline: {}, appliedAt: "" } as const;
  render(<AiRevisionCompare staged={staged} current={createEmptyRoleDraft()} ai={ai} platform="android" templateId="basic" onPreview={vi.fn()} onApply={vi.fn()} onDismiss={vi.fn()} applying={false} />);
  expect(screen.getByText("비교 준비 중")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "적용" })).not.toBeInTheDocument();
});
