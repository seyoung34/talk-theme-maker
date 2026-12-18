import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import * as analytics from "@/lib/analytics/ga4";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AiRevisionCompare } from "./AiRevisionCompare";
import { createEmptyRoleDraft } from "@/lib/theme/role/projection";
const mocks = vi.hoisted(() => ({ assemble: vi.fn() }));
vi.mock("@/lib/theme/engineResult/applyToEditor", () => ({ assembleEngineRevisionForEditor: mocks.assemble }));
beforeEach(() => { mocks.assemble.mockReset().mockImplementation(() => new Promise(() => {})); });
afterEach(cleanup);
it("reports visible comparison once and counts only applied roles on success", async () => {
  const track = vi.spyOn(analytics, "trackAnalyticsEvent").mockImplementation(() => {});
  const current = createEmptyRoleDraft();
  const staged = { source: "engine", jobId: "j", title: "cat", files: new Map(), manifest: { revision: 1, slots: { android: [], ios: [] } } } as unknown as Parameters<typeof AiRevisionCompare>[0]["staged"];
  mocks.assemble.mockResolvedValue({ ok: true, changedRoles: ["chat_background_color", "main_background"], appliedRoles: ["main_background"], keptUserRoles: ["chat_background_color"], incomingRoleDraft: current, platformView: {}, summary: { bubbleFallback: null } });
  const props = { staged, current, platform: "ios" as const, templateId: "basic" as const, onPreview: vi.fn(), onApply: vi.fn(async () => true), onDismiss: vi.fn(), applying: false };
  const view = render(<AiRevisionCompare {...props} analyticsVisible={false} />);
  expect(track).not.toHaveBeenCalled();
  view.rerender(<AiRevisionCompare {...props} analyticsVisible />);
  await screen.findByRole("button", { name: "적용" });
  expect(track).toHaveBeenCalledExactlyOnceWith("ai_compare_viewed", { kind: "initial" });
  fireEvent.click(screen.getByRole("button", { name: "적용" }));
  await waitFor(() => expect(track).toHaveBeenCalledWith("ai_compare_applied", { kind: "initial", applied_roles_count: 1, overwrite_count: 0 }));
  track.mockRestore();
});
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

it.each([0, 1])("shows actual revision charge and keeps a recoverable dismissal: %s", chargedCredits => {
 const staged = { jobId: "j", since: 1, chargedCredits, manifest: { revision: 2 }, files: new Map(), changedSlotIds: [], revision: { id: "r", noticesKo: [], failures: [], state: "partial" } } as unknown as Parameters<typeof AiRevisionCompare>[0]["staged"];
 const dismiss = vi.fn();
 render(<AiRevisionCompare staged={staged} current={createEmptyRoleDraft()} platform="android" templateId="basic" onPreview={vi.fn()} onApply={vi.fn()} onDismiss={dismiss} applying={false} />);
 expect(screen.getByText(chargedCredits === 0 ? "무료 수정 1회 사용" : "1크레딧 사용")).toBeInTheDocument();
 expect(screen.getByText(/나중에 다시 볼 수 있어요/)).toBeInTheDocument();
 fireEvent.click(screen.getByRole("button", { name: "적용 안 함" })); expect(dismiss).toHaveBeenCalledOnce();
});
