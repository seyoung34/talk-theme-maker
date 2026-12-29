import { expect, it } from "vitest";
import { loadFixtureEngineResult } from "./client";
import { assembleEngineResultForEditor, assembleEngineRevisionForEditor } from "./applyToEditor";
import { captureBaseline } from "./aiProject";
import { roleToSlot } from "@/lib/theme/role/registry";

it("preserves user edits by default and overwrites only explicitly selected changed roles", async () => {
  const fixture = await loadFixtureEngineResult();
  const options = { activePlatform: "android" as const, templateId: "basic" as const, composeBubbles: async () => ({ ok: false as const, issues: ["test failure"] }) };
  const initial = await assembleEngineResultForEditor(fixture.manifest, fixture.files, options);
  if (!initial.ok) throw new Error(initial.issues.join());
  const ai = { schema: 1 as const, jobId: fixture.manifest.jobId, appliedRevision: 1, baseline: captureBaseline(initial.roleDraft), appliedAt: new Date().toISOString() };
  const current = { ...initial.roleDraft, colors: { ...initial.roleDraft.colors, chat_background: "#123456", main_background: "#654321" } };
  const changedSlotIds = [roleToSlot("chat_background", "android")!.id, roleToSlot("bubble_me_1", "android")!.id];
  const kept = await assembleEngineRevisionForEditor(fixture.manifest, fixture.files, { ...options, current, ai, changedSlotIds, overwriteRoles: [] });
  expect(kept.ok && kept.keptUserRoles).toContain("chat_background");
  expect(kept.ok && kept.roleDraft.colors.chat_background).toBe("#123456");
  const overwritten = await assembleEngineRevisionForEditor(fixture.manifest, fixture.files, { ...options, current, ai, changedSlotIds, overwriteRoles: ["chat_background"] });
  expect(overwritten.ok && overwritten.appliedRoles).toContain("chat_background");
  expect(overwritten.ok && overwritten.roleDraft.colors.main_background).toBe("#654321");
  expect(overwritten.ok && overwritten.appliedRoles).not.toContain("bubble_me_1");
  expect(overwritten.ok && overwritten.summary.bubbleFallback).toBeTruthy();
});

it("preserves an operator color even if revision overwrite is requested", async () => {
  const fixture = await loadFixtureEngineResult();
  const options = { activePlatform: "android" as const, templateId: "basic" as const, composeBubbles: async () => ({ ok: false as const, issues: ["test"] }) };
  const initial = await assembleEngineResultForEditor(fixture.manifest, fixture.files, options);
  if (!initial.ok) throw new Error(initial.issues.join());
  const role = fixture.manifest.slots.android.find(slot => slot.role === "main_title_color")?.role;
  if (role !== "main_title_color") throw new Error("missing test color");
  const current = { ...initial.roleDraft, colors: { ...initial.roleDraft.colors, [role]: "#123456" }, setBy: { ...initial.roleDraft.setBy, [role]: "operator" as const } };
  const ai = { schema: 1 as const, jobId: fixture.manifest.jobId, appliedRevision: 1, baseline: captureBaseline(initial.roleDraft), appliedAt: new Date().toISOString() };
  const result = await assembleEngineRevisionForEditor(fixture.manifest, fixture.files, { ...options, current, ai, changedSlotIds: [roleToSlot(role, "android")!.id], overwriteRoles: [role] });
  expect(result.ok && result.keptUserRoles).toContain(role);
  expect(result.ok && result.roleDraft.colors[role]).toBe("#123456");
});
