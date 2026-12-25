// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { aiActiveJobStorageKey, aiStartHandoffKey } from "@/components/project/aiStartHandoff";
import { deleteLocalUserThemeData } from "@/lib/theme/project/deleteLocalUserData";

vi.mock("@/lib/theme/localDatabase", () => ({
  themeDatabaseStores: {
    userTemplates: "userTemplates",
    editorRecoveryDrafts: "editorRecoveryDrafts",
    editorAutosaveDrafts: "editorAutosaveDrafts",
  },
  openThemeDatabase: vi.fn(async () => {
    const tx = {
      objectStore: () => ({ clear: vi.fn() }),
      oncomplete: null as null | (() => void),
      onerror: null as null | (() => void),
      onabort: null as null | (() => void),
    };
    setTimeout(() => tx.oncomplete?.(), 0);
    return {
      transaction: () => tx,
      close: vi.fn(),
    };
  }),
}));

describe("deleteLocalUserThemeData", () => {
  afterEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
  });

  it("removes AI handoff and active job keys from sessionStorage", async () => {
    window.sessionStorage.setItem(aiStartHandoffKey, "handoff");
    window.sessionStorage.setItem(aiActiveJobStorageKey, "active");

    await deleteLocalUserThemeData();

    expect(window.sessionStorage.getItem(aiStartHandoffKey)).toBeNull();
    expect(window.sessionStorage.getItem(aiActiveJobStorageKey)).toBeNull();
  });
});
