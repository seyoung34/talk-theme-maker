import { describe, expect, it } from "vitest";
import { decideEntry, decideStart, entryPolicy, restoredVersion, savedAiJobToRestore, sessionStart, templateAttempt } from "./editorEntryDecision";

const start = { templateId: "basic", platform: "android", userTemplateId: "previous" } as const;
const input = { mode: "user", aiJobId: null, lastPlatform: "ios", oneShotRequest: start } as const;
const entry = { mode: "user", start, autosave: { updatedAt: 42 } } as const;

describe("decideStart", () => {
  it("prefers AI, then URL over storage, and ignores URLs for admin", () => {
    const urlStart = { templateId: "basic", platform: "ios", urlTemplate: "basic", intent: "download" } as const;
    expect(decideStart({ ...input, urlStart }).source).toBe("url");
    expect(decideStart({ ...input, urlStart, aiJobId: "job" }).source).toBe("ai");
    expect(decideStart({ ...input, urlStart, mode: "admin" }).source).toBe("request");
  });

  it.each([null, start, { ...start, aiJobId: "old" }])("AI 이력은 다른 시작 요청이나 세션의 템플릿을 열지 않는다 (%#)", oneShotRequest => {
    const payload = { templateId: "basic", platform: "ios", editMode: "user" };
    expect(decideStart({ ...input, oneShotRequest, aiJobId: "new" })).toEqual({
      source: "ai", consumeRequest: true, payload: { ...payload, aiJobId: "new" }, session: payload,
    });
  });

  it("일치하는 요청만 한 번 사용하고 세션에서 세 키를 뺀다", () => {
    const request = Object.freeze({ ...start, aiJobId: "job", handoffId: "held", autosaveAction: "replace" } as const);
    expect(decideStart({ ...input, oneShotRequest: request, aiJobId: "job" })).toEqual({
      source: "request", consumeRequest: true, payload: request, session: { ...start, editMode: "user" },
    });
  });

  it("주소에 없는 AI 요청은 버리고 다른 모드 요청은 보존한다", () => {
    const oneShotRequest = { ...start, editMode: "user", aiJobId: "old" } as const;
    expect(decideStart({ ...input, oneShotRequest })).toEqual({ source: "session", consumeRequest: true });
    expect(decideStart({ ...input, oneShotRequest, mode: "admin" })).toEqual({ source: "session", consumeRequest: false });
  });

  it("세션의 오래된 준비물과 AI 작업을 재사용하지 않는다", () => {
    expect(sessionStart(Object.freeze({ ...start, handoffId: "old", aiJobId: "job" }))).toEqual({ ...start, fromSession: true });
    expect(savedAiJobToRestore("saved", true)).toBeNull();
    expect(savedAiJobToRestore("saved", false)).toBe("saved");
  });
});

describe("decideEntry", () => {
  it.each([null, sessionStart({ ...start, autosaveAction: "replace" }), { ...start, autosaveAction: "resume" as const }])("직접 진입·새로고침·명시적 이어하기는 자동 복원한다 (%#)", payload => {
    expect(decideEntry({ ...entry, start: payload })).toEqual({
      source: "autosave", record: entry.autosave, expectedUpdatedAt: 42, clearAiJob: false,
    });
  });

  it("새 시작에만 묻고 모달에서 이어하기를 고르면 AI 주소도 지운다", () => {
    expect(decideEntry(entry)).toEqual({ source: "prompt", record: entry.autosave });
    expect(decideEntry({ ...entry, answer: "resume" })).toMatchObject({ source: "autosave", clearAiJob: true, expectedUpdatedAt: 42 });
  });

  it("갤러리와 모달의 교체 선택 모두 첫 수정 때 읽었던 버전만 교체한다", () => {
    const replacement = { source: "template", expectedUpdatedAt: 42, deferredReplacement: true };
    expect(decideEntry({ ...entry, answer: "replace" })).toMatchObject(replacement);
    expect(decideEntry({ ...entry, start: { ...start, autosaveAction: "replace" } })).toMatchObject(replacement);
  });

  it("관리자 또는 저장본이 없는 경우 교체 기준선을 잡지 않는다", () => {
    const fresh = { source: "template", payload: start, expectedUpdatedAt: null, deferredReplacement: false };
    expect(decideEntry({ ...entry, mode: "admin" })).toEqual(fresh);
    expect(decideEntry({ ...entry, autosave: null })).toEqual(fresh);
    expect(decideEntry({ ...entry, start: null, autosave: null })).toEqual({ source: "empty" });
  });

  it("관리자는 URL 작업을 무시하고 로컬 자동 저장을 정리한다", () => {
    expect(entryPolicy("admin")).toEqual({ readUrlJob: false, autosave: "clear" });
    expect(decideStart({ ...input, mode: "admin", aiJobId: "job" })).toMatchObject({ source: "request", payload: start });
  });

  it("더 높은 스키마로 복원에 실패하면 저장 버전을 승인하지 않는다", () => {
    expect(restoredVersion(42, false)).toBeNull();
    expect(restoredVersion(42, true)).toBe(42);
  });

  it("인증이 바뀌면 준비물 없이 두 번만 다시 읽는다", () => {
    expect([0, 1, 2, 3].map(templateAttempt)).toEqual(["use-handoff", "reload", "reload", "error"]);
  });
});
