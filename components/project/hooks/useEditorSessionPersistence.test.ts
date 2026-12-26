// @vitest-environment happy-dom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

const push = vi.hoisted(() => vi.fn());
const saveRecoveryDraft = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("@/lib/theme/project/recoveryDraft", () => ({ saveRecoveryDraft }));
vi.mock("@/components/project/editorSnapshot", () => ({ buildEditorSnapshot: vi.fn(), toAutosaveInput: vi.fn(), toRecoveryInput: vi.fn() }));
vi.mock("@/components/project/draftSignature", () => ({ createEditorSignature: () => "s", createRoleEditorSignatureCached: () => "s", createSignatureCache: vi.fn() }));
vi.mock("@/components/project/hooks/useEditorAutosave", () => ({ useEditorAutosave: () => ({ status: "idle", flushAutosave: vi.fn(), resetAutosave: vi.fn(), rebaseAutosave: vi.fn() }) }));

import { useEditorSessionPersistence } from "./useEditorSessionPersistence";

afterEach(() => { cleanup(); vi.clearAllMocks(); vi.restoreAllMocks(); });

it("복구 임시 저장에 실패하면 확인하기 전에는 이동하지 않는다", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  saveRecoveryDraft.mockRejectedValue(new Error("quota"));
  const options = { nav: {}, draft: {}, getDraft: () => ({}), aiProjectRef: { current: undefined }, setNotice: vi.fn(), blockWhileMaterializationPending: () => false } as never;
  const { result } = renderHook(() => useEditorSessionPersistence(options));
  const leave = () => act(() => result.current.persistRecoveryThenNavigate("insufficient_credits", "credits", {} as never));

  await leave();
  expect(result.current.unsavedNavigation).toBe("credits");
  expect(push).not.toHaveBeenCalled();
  act(() => result.current.cancelUnsavedNavigation());
  expect(result.current.unsavedNavigation).toBeNull();
  expect(push).not.toHaveBeenCalled();

  await leave();
  act(() => result.current.confirmUnsavedNavigation());
  expect(result.current.unsavedNavigation).toBeNull();
  expect(push).toHaveBeenCalledExactlyOnceWith("/credits?entry=export_block&returnTo=%2Fedit");
});
