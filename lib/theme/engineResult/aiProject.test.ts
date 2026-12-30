import { describe, expect, it } from "vitest";
import { createEmptyRoleDraft } from "@/lib/theme/role/projection";
import { autoToneCandidateId } from "@/lib/theme/autoColor";
import { revisionReasonKo, revisionComparisonSince, captureBaseline, mergeRevisionIntoDraft, readAiProject, roleFingerprint, userModifiedRoles } from "./aiProject";

describe("AI role provenance", () => {
  it("detects edits and exact restoration, without reading Blob content", () => {
    const draft = createEmptyRoleDraft();
    const ai = { schema: 1 as const, jobId: "job", appliedRevision: 1, baseline: captureBaseline(draft), appliedAt: new Date().toISOString() };
    expect(userModifiedRoles(draft, ai)).toEqual([]);
    draft.colors.chat_background = "#abcdef";
    expect(userModifiedRoles(draft, ai)).toEqual(["chat_background"]);
    delete draft.colors.chat_background;
    expect(userModifiedRoles(draft, ai)).toEqual([]);
    draft.uploads.chat_background = [{ id: "a", file: new File(["a"], "a") }];
    const hash = roleFingerprint(draft, "chat_background");
    draft.uploads.chat_background = [{ id: "a", file: new File(["b"], "b") }];
    expect(roleFingerprint(draft, "chat_background")).toBe(hash);
    draft.uploads.chat_background[0].id = "b";
    expect(roleFingerprint(draft, "chat_background")).not.toBe(hash);
  });
  it("merges every map, removes missing values and preserves unrelated roles", () => {
    const current = createEmptyRoleDraft(), next = createEmptyRoleDraft();
    expect(Object.keys(current).sort()).toEqual(["schema","colors","selections","uploads","remoteUploadRefs","bubble"].sort());
    expect(Object.keys(current.bubble).sort()).toEqual(["geometry","flipX","designs","decorationSources"].sort());
    const maps = ["colors", "selections", "uploads", "remoteUploadRefs", "shadow"];
    for (const key of maps) { Object.assign(current, { [key]: { chat_background: "old", main_background: "keep" } }); Object.assign(next, { [key]: { chat_background: "new" } }); }
    for (const key of [...Object.keys(current.bubble), "legacy"]) { Object.assign(current.bubble, { [key]: { bubble_me_1: "old", bubble_you_1: "keep" } }); Object.assign(next.bubble, { [key]: { bubble_me_1: "new" } }); }
    const merged = mergeRevisionIntoDraft(current,next,["chat_background","bubble_me_1"]);
    for (const key of maps) expect((merged as unknown as Record<string, unknown>)[key]).toEqual({ chat_background: "new", main_background: "keep" });
    for (const map of Object.values(merged.bubble)) expect(map).toEqual({ bubble_me_1: "new", bubble_you_1: "keep" });
    expect(mergeRevisionIntoDraft(merged,createEmptyRoleDraft(),["chat_background"]).colors).toEqual({ main_background: "keep" });
    expect(current.colors.chat_background).toBe("old");
  });
  it("rejects malformed provenance alone", () => {
    expect(readAiProject({ schema: 2 })).toBeUndefined();
    expect(readAiProject({ schema: 1, jobId: "x", appliedRevision: 0, baseline: {}, appliedAt: "bad" })).toBeUndefined();
    const ai = { schema: 1, jobId: "x", appliedRevision: 1, baseline: {}, appliedAt: new Date().toISOString() };
    expect(readAiProject(ai)).toEqual(ai);
  });
});

it("preserves optional prompt and quality in the autosave contract", () => {
  const saved = { schema: 1, jobId: "job", appliedRevision: 2, baseline: {}, appliedAt: "2026-12-01T00:00:00Z", prompt: "저장된 고양이", quality: 4 };
  expect(readAiProject(saved)).toEqual(saved);
  expect(readAiProject({ ...saved, quality: 99, prompt: 42 })).not.toHaveProperty("prompt");
  expect(readAiProject({ ...saved, quality: 99 })).not.toHaveProperty("quality");
});

it("protects explicit operator intent even when the value equals its baseline", () => {
  const draft = createEmptyRoleDraft();
  const ai = { schema: 1 as const, jobId: "j", appliedRevision: 1, baseline: captureBaseline(draft), appliedAt: new Date().toISOString() };
  draft.setBy = { chat_background_color: "operator" };
  expect(userModifiedRoles(draft, ai)).toEqual(["chat_background_color"]);
  expect(mergeRevisionIntoDraft(draft, createEmptyRoleDraft(), ["chat_background_color"]).setBy?.chat_background_color).toBe("operator");
  const restored = mergeRevisionIntoDraft(draft, createEmptyRoleDraft(), ["chat_background_color"], { protectColors: false });
  expect(restored.setBy?.chat_background_color).toBe("auto");
  expect(userModifiedRoles(restored, ai)).toEqual([]);
});

it("keeps global metadata unless explicitly set or cleared and protects pinned colors", () => {
  const current = createEmptyRoleDraft();
  current.themeMode = "light";
  current.colorSeeds = { accent: "#111111" };
  current.colors.main_title_color = "#123456";
  current.setBy = { main_title_color: "operator" };
  const incoming = createEmptyRoleDraft();
  incoming.themeMode = "dark";
  incoming.colorSeeds = { accent: "#abcdef" };
  incoming.colors.main_title_color = "#ffffff";
  const unchanged = mergeRevisionIntoDraft(current, incoming, ["main_title_color"]);
  expect(unchanged.themeMode).toBe("light");
  expect(unchanged.colorSeeds).toEqual(current.colorSeeds);
  expect(unchanged.colors.main_title_color).toBe("#123456");
  expect(mergeRevisionIntoDraft(current, incoming, ["main_title_color"], { overwriteRoles: ["main_title_color"] }).colors.main_title_color).toBe("#ffffff");
  const tone = { ...current, setBy: { main_title_color: "auto" as const }, selections: { ...current.selections, main_title_color: autoToneCandidateId } };
  expect(mergeRevisionIntoDraft(tone, incoming, ["main_title_color"]).colors.main_title_color).toBe("#ffffff");
  const ai = { schema: 1 as const, jobId: "j", appliedRevision: 1, baseline: captureBaseline(current), appliedAt: "" };
  expect(userModifiedRoles(tone, ai)).not.toContain("main_title_color");
  expect(userModifiedRoles({ ...tone, setBy: { main_title_color: "operator" } }, ai)).toContain("main_title_color");
  const cleared = mergeRevisionIntoDraft(current, incoming, [], { globals: { themeMode: { kind: "clear" }, colorSeeds: { kind: "clear" } } });
  expect(cleared.themeMode).toBeUndefined();
  expect(cleared.colorSeeds).toBeUndefined();
  const set = mergeRevisionIntoDraft(current, incoming, [], { globals: { themeMode: { kind: "set", value: "dark" }, colorSeeds: { kind: "set", value: { accent: "#abcdef" } } } });
  expect(set.themeMode).toBe("dark");
  expect(set.colorSeeds).toEqual({ accent: "#abcdef" });
});

it("reads old projects and bounds sanitized additive thread", () => {
  const old = { schema: 1, jobId: "job", appliedRevision: 1, baseline: {}, appliedAt: "2026-12-18T00:00:00Z", prompt: "original" };
  expect(readAiProject(old)).toEqual(old);
  const entry = { id: "a", at: old.appliedAt, kind: "user", text: "revision" };
  expect(readAiProject({ ...old, thread: [null, { ...entry, kind: "unknown" }, entry] })?.thread).toEqual([entry]);
  expect(readAiProject({ ...old, thread: Array.from({ length: 80 }, (_, id) => ({ ...entry, id: String(id) })) })?.thread).toHaveLength(60);
});

it("drops empty sanitized threads and bounds intent strings after ID dedupe", () => {
  const base = { schema: 1, jobId: "job", appliedRevision: 1, baseline: {}, appliedAt: "2026-12-18T00:00:00Z", prompt: "original" };
  for (const thread of [[], [null, { kind: "unknown" }]]) expect(readAiProject({ ...base, thread })).not.toHaveProperty("thread");
  const entry = { id: "same", at: base.appliedAt, kind: "intent", text: "first", intent: { status: "ready", resolution: "pending", targets: ["x".repeat(200)], preserved: ["y".repeat(200)] } };
  const thread = readAiProject({ ...base, thread: [entry, { ...entry, text: "duplicate" }] })?.thread;
  expect(thread).toHaveLength(1);
  expect(thread?.[0].text).toBe("first");
  expect(thread?.[0].intent?.targets[0]).toHaveLength(100);
  expect(thread?.[0].intent?.preserved[0]).toHaveLength(100);
});


it.each(["ambiguous", "multiple", "conflict", "partly-unsupported"])("sanitizes legacy intent reason %s without losing provenance", reason => {
 const project = readAiProject({ schema: 1, jobId: "j", appliedRevision: 1, appliedAt: "2026-12-19T00:00:00Z", baseline: { chat_background: "fingerprint" }, stagedRevisionId: "r", stagedSince: 1, revisionDisabled: true, dismissedRevision: { id: "old", revision: 2, since: 1, slotIds: ["chat_background"] }, revisionCharges: { r: 1 }, thread: [{ id: "i", at: "2026-12-19T00:00:00Z", kind: "intent", text: reason, intent: { status: "confirm", targets: [], preserved: [], reason, resolution: "pending" } }] });
 expect(project?.thread?.[0].text).not.toBe(reason);
 expect(project?.thread?.[0].intent?.reason).not.toBe(reason);
 expect(project?.baseline).toEqual({ chat_background: "fingerprint" });
 expect(project?.stagedRevisionId).toBe("r"); expect(project?.revisionDisabled).toBe(true);
 expect(project?.dismissedRevision?.slotIds).toEqual(["chat_background"]);
 expect(project?.revisionCharges).toEqual({ r: 1 });
});

it("excludes rejected slots using a diff cursor rather than permanently blocking slot IDs", () => {
 const ai = { schema: 1 as const, jobId: "j", appliedRevision: 1, baseline: {}, appliedAt: "2026-12-19T00:00:00Z", dismissedRevision: { id: "r", revision: 3, since: 1, slotIds: ["chat_background"] } };
 expect(revisionComparisonSince(ai)).toBe(3);
 expect(revisionComparisonSince({ ...ai, appliedRevision: 4 })).toBe(4);
 expect(revisionComparisonSince({ ...ai, dismissedRevision: undefined })).toBe(1);
});


it.each(["AI가 바꿀 항목을 확인해 주세요", "PNG 이미지는 직접 바꿔 주세요", "선택한 항목을 확인해 주세요"])("preserves Korean reasons containing product terms: %s", reason => {
 expect(revisionReasonKo(reason)).toBe(reason);
});
it("replaces unknown English internal codes with Korean guidance", () => {
 expect(revisionReasonKo("new-internal-reason")).toBe("바꿀 항목을 확인해 주세요.");
});
