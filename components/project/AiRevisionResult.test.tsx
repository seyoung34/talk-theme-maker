import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import * as analytics from "@/lib/analytics/ga4";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AiRevisionResult } from "./AiRevisionResult";
import { createEmptyRoleDraft } from "@/lib/theme/role/projection";

const mocks = vi.hoisted(() => ({ assemble: vi.fn() }));
vi.mock("@/lib/theme/engineResult/applyToEditor", () => ({ assembleEngineRevisionForEditor: mocks.assemble }));
beforeEach(() => { mocks.assemble.mockReset().mockImplementation(() => new Promise(() => {})); });
afterEach(cleanup);

type Props = Parameters<typeof AiRevisionResult>[0];
const ai = { schema: 1, jobId: "j", appliedRevision: 1, baseline: {}, appliedAt: "" } as const;
const stagedWith = (extra: Record<string, unknown> = {}, revision: Record<string, unknown> = {}) => ({ jobId: "j", since: 1, files: new Map(), changedSlotIds: [], manifest: { revision: 2 }, revision: { id: "r", noticesKo: [], failures: [], state: "succeeded", ...revision }, ...extra }) as unknown as Props["staged"];
const assembledWith = (keptUserRoles: string[] = []) => ({ ok: true, changedRoles: ["main_background"], appliedRoles: ["main_background"], keptUserRoles, platformView: { view: true }, summary: { bubbleFallback: null } });
const baseProps = () => ({ staged: stagedWith(), current: createEmptyRoleDraft(), ai, platform: "android" as const, templateId: "basic" as const, onPreview: vi.fn(), onApply: vi.fn(async () => true), onDismiss: vi.fn(), applying: false });

it("previews the result and applies it without any comparison or raw role keys", async () => {
  const track = vi.spyOn(analytics, "trackAnalyticsEvent").mockImplementation(() => {});
  mocks.assemble.mockResolvedValue(assembledWith());
  const props = baseProps();
  const view = render(<AiRevisionResult {...props} />);
  await screen.findByRole("button", { name: "적용" });
  await waitFor(() => expect(props.onPreview).toHaveBeenLastCalledWith({ view: true }));
  expect(screen.queryByRole("checkbox")).toBeNull();
  expect(screen.queryByText("지금")).toBeNull();
  expect(view.container.textContent).not.toMatch(/main_background|바뀐 요소/);
  fireEvent.click(screen.getByRole("button", { name: "적용" }));
  await waitFor(() => expect(props.onApply).toHaveBeenCalledWith([]));
  await waitFor(() => expect(track).toHaveBeenCalledWith("ai_compare_applied", { kind: "revision", applied_roles_count: 1, overwrite_count: 0 }));
  track.mockRestore();
});

it("does not allow applying while the result is assembling", () => {
  render(<AiRevisionResult {...baseProps()} />);
  expect(screen.getByRole<HTMLButtonElement>("button", { name: "결과 준비 중" }).disabled).toBe(true);
});

it.each([false, true])("colors default to replace and images default to keep: %s", async change => {
  mocks.assemble.mockResolvedValue(assembledWith(["main_header_color", "chat_background"]));
  const props = baseProps();
  render(<AiRevisionResult {...props} />);
  const color = await screen.findByRole("checkbox", { name: /직접 고친 색 1곳/ });
  const image = screen.getByRole("checkbox", { name: /직접 고친 이미지·요소 1곳/ });
  expect(color).toBeChecked();
  expect(image).not.toBeChecked();
  if (change) { fireEvent.click(color); fireEvent.click(image); }
  await waitFor(() => expect(screen.getByRole("button", { name: "적용" })).toBeEnabled());
  fireEvent.click(screen.getByRole("button", { name: "적용" }));
  expect(props.onApply).toHaveBeenCalledWith(change ? ["chat_background"] : ["main_header_color"]);
});

it.each([0, 1])("shows actual revision charge and keeps a recoverable dismissal: %s", chargedCredits => {
  const props = { ...baseProps(), staged: stagedWith({ chargedCredits }, { state: "partial" }) };
  render(<AiRevisionResult {...props} />);
  expect(screen.getByText(chargedCredits === 0 ? "무료 수정 1회 사용" : "1크레딧 사용")).toBeInTheDocument();
  expect(screen.getByText(/나중에 다시 볼 수 있어요/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "적용 안 함" }));
  expect(props.onDismiss).toHaveBeenCalledOnce();
});
