import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AiRevisionCompare } from "./AiRevisionCompare";
import { createEmptyRoleDraft } from "@/lib/theme/role/projection";
const mocks = vi.hoisted(() => ({ assemble: vi.fn() }));
vi.mock("@/lib/theme/engineResult/applyToEditor", () => ({ assembleEngineRevisionForEditor: mocks.assemble }));
beforeEach(() => { mocks.assemble.mockReset().mockImplementation(() => new Promise(() => {})); });
afterEach(cleanup);
it("does not allow applying while the comparison is assembling", () => {
  const staged = { manifest: {}, files: new Map(), changedSlotIds: [], revision: { noticesKo: [], failures: [], state: "succeeded" } } as unknown as Parameters<typeof AiRevisionCompare>[0]["staged"];
  const ai = { schema: 1, jobId: "job", appliedRevision: 1, baseline: {}, appliedAt: "" } as const;
  render(<AiRevisionCompare staged={staged} current={createEmptyRoleDraft()} ai={ai} platform="android" templateId="basic" onPreview={vi.fn()} onApply={vi.fn()} onDismiss={vi.fn()} applying={false} />);
  expect(screen.getByText("비교 준비 중")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "적용" })).not.toBeInTheDocument();
});

it.each([false, true])("first result comparison defaults to keep and permits overwrite: %s", async overwrite => {
  const current = createEmptyRoleDraft();
  current.setBy = { chat_background_color: "operator" };
  const incoming = createEmptyRoleDraft();
  const staged = { source: "engine", jobId: "j", title: "cat", files: new Map(), manifest: { revision: 1, slots: { android: [], ios: [] } } } as unknown as Parameters<typeof AiRevisionCompare>[0]["staged"];
  mocks.assemble.mockResolvedValue({ ok: true, changedRoles: ["chat_background_color"], keptUserRoles: ["chat_background_color"], incomingRoleDraft: incoming, platformView: {}, summary: { bubbleFallback: null } });
  const onApply = vi.fn();
  render(<AiRevisionCompare staged={staged} current={current} platform="ios" templateId="basic" onPreview={vi.fn()} onApply={onApply} onDismiss={vi.fn()} applying={false} />);
  const checkbox = await screen.findByRole("checkbox");
  expect(checkbox).not.toBeChecked();
  if (overwrite) fireEvent.click(checkbox);
  fireEvent.click(await screen.findByRole("button", { name: "적용" }));
  expect(onApply).toHaveBeenCalledWith(overwrite ? ["chat_background_color"] : []);
});

it.each(["tab_icon_chats_focused", "theme_icon", "passcode_indicator_1_checked"] as const)("shows %s in Korean and protects operator edits", async role => {
  const current = createEmptyRoleDraft();
  current.setBy = { [role]: "operator" };
  const staged = { source: "engine", jobId: "j", title: "cat", files: new Map(), manifest: { revision: 2, slots: { android: [], ios: [] } } } as unknown as Parameters<typeof AiRevisionCompare>[0]["staged"];
  mocks.assemble.mockResolvedValue({ ok: true, changedRoles: [role], keptUserRoles: [role], incomingRoleDraft: createEmptyRoleDraft(), platformView: {}, summary: { bubbleFallback: null } });
  const onApply = vi.fn();
  render(<AiRevisionCompare staged={staged} current={current} platform="android" templateId="basic" onPreview={vi.fn()} onApply={onApply} onDismiss={vi.fn()} applying={false} />);
  expect(await screen.findByRole("checkbox")).not.toBeChecked();
  expect(screen.queryByText(role)).not.toBeInTheDocument();
  fireEvent.click(await screen.findByRole("button", { name: "적용" }));
  expect(onApply).toHaveBeenCalledWith([]);
});
