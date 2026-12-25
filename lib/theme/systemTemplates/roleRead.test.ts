// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildSystemRoleDraft } from "@/lib/theme/role/systemStore/draft";
import * as projection from "@/lib/theme/role/systemStore/projection";
import { computeVariantSig } from "@/lib/theme/role/systemStore/signature";
import { makeRow, slotIdOf } from "@/lib/theme/role/systemStore/testFixtures";
import { mergeSystemVariantViews, systemVariantToThemeDraft } from "@/lib/theme/role/systemVariantMerge";
import { resolveAndroidNinePatchMarkers } from "@/lib/theme/android/export";
import { getIosCssValues } from "@/lib/theme/ios/export";
import type { SystemTemplateMetadataRecord } from "@/lib/theme/systemTemplates/types";

const state = vi.hoisted(() => ({ bundle: {} as Record<string, unknown>, rows: [] as unknown[], selects: [] as string[] }));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({ from: (table: string) => ({ select: (columns: string) => {
  state.selects.push(columns);
  return { eq: (key: string) => table === "system_template_bundles" ? { maybeSingle: async () => ({ data: state.bundle, error: null }) } : key === "id" ? { maybeSingle: async () => ({ data: null, error: null }) } : Promise.resolve({ data: state.rows, error: null }) };
} }) }) }));
import { systemTemplateRepository } from "./supabaseRepository";

const rows = [makeRow("android", { colors: { main_header_color: "#FF111111" }, images: { chat_background: [{ n: "small", size: 100 }] } }), makeRow("ios", { colors: { tab_text_color: "#FF222222" }, images: { chat_background: [{ n: "large", size: 200 }] } })];
const record = (row: typeof rows[number]) => ({ id: row.id, bundleId: row.bundle_id, title: "", baseTemplateId: "basic", platform: row.platform, status: "published", visibility: "public", pricingType: "free", tags: [], createdAt: 0, updatedAt: 0, overrides: { colors: row.colors, candidateSelections: row.candidate_selections, bubbleEdits: row.bubble_edits, uploadRefs: row.upload_refs, uploads: {} } }) as SystemTemplateMetadataRecord;

beforeEach(async () => {
  state.rows = rows;
  state.selects = [];
  state.bundle = { id: "bundle-1", role_draft: buildSystemRoleDraft({ id: "bundle-1" }, rows).draft, role_draft_schema: 1, role_draft_sigs: { android: await computeVariantSig(rows[0]), ios: await computeVariantSig(rows[1]) } };
});

describe("system role read", () => {
  it.each([0, 1])("reads a fresh single-platform draft and rejects missing platform fields (%i)", async (index) => {
    const row = rows[index];
    const platform = row.platform as "android" | "ios";
    const opposite = platform === "android" ? "ios" : "android";
    const draft = buildSystemRoleDraft({ id: "bundle-1" }, [row]).draft;
    state.rows = [row];
    state.bundle = { id: "bundle-1", role_draft: draft, role_draft_schema: 1, role_draft_sigs: { [platform]: await computeVariantSig(row), [opposite]: null } };
    const views = await systemTemplateRepository.getFreshRoleViews("bundle-1");
    expect(views?.[platform]).toEqual(systemVariantToThemeDraft(record(row), {}));
    expect(views?.[opposite]).toBeUndefined();
    const project = vi.spyOn(projection, "projectSystemStoreDraft").mockReturnValue(views![platform]!);
    try {
      for (const field of ["ids", "overrides"] as const) {
        const broken = structuredClone(draft);
        delete broken[field][platform];
        state.bundle.role_draft = broken;
        expect(await systemTemplateRepository.getFreshRoleViews("bundle-1")).toBeNull();
      }
    } finally { project.mockRestore(); }
  });
  it("keeps the legacy metadata select free of role columns", async () => {
    await systemTemplateRepository.getMetadata("v");
    expect(state.selects).toHaveLength(1);
    expect(state.selects[0]).not.toContain("role_draft");
  });
  it("uses fresh views and matches the fallback merge with one-sided colors and different image sizes", async () => {
    const views = await systemTemplateRepository.getFreshRoleViews("bundle-1");
    expect(views?.android).toBeDefined();
    const merge = (android: ReturnType<typeof systemVariantToThemeDraft>, ios: ReturnType<typeof systemVariantToThemeDraft>) => mergeSystemVariantViews({ templateId: "basic", active: { platform: "android", view: android }, other: { platform: "ios", view: ios } });
    expect(merge(views!.android!, views!.ios!).view).toEqual(merge(systemVariantToThemeDraft(record(rows[0]), {}), systemVariantToThemeDraft(record(rows[1]), {})).view);
    expect(merge(views!.android!, views!.ios!).needsResize).toHaveLength(1);
  });
  it("preserves geometry-based export after projecting fresh role storage with discarded legacy fields", async () => {
    const geometry = { stretch: { x: 30, y: 20 }, contentInsets: { top: 8, right: 12, bottom: 10, left: 14 } };
    const markers = { top: { start: 1, end: 3 }, left: { start: 1, end: 3 }, bottom: { start: 2, end: 40 }, right: { start: 2, end: 30 } };
    const legacy = { geometry: { bubble_me_1: geometry }, markers: { bubble_me_1: markers }, insets: { bubble_me_1: { top: 1, right: 2, bottom: 3, left: 4 } }, stretch: { bubble_me_1: { x: 1, y: 2 } } };
    const variants = [makeRow("android", legacy), makeRow("ios", legacy)];
    state.rows = variants;
    state.bundle = { id: "bundle-1", role_draft: buildSystemRoleDraft({ id: "bundle-1" }, variants).draft, role_draft_schema: 1, role_draft_sigs: { android: await computeVariantSig(variants[0]), ios: await computeVariantSig(variants[1]) } };
    const fresh = await systemTemplateRepository.getFreshRoleViews("bundle-1");
    expect(fresh).not.toBeNull();
    const raw = variants.map((row) => systemVariantToThemeDraft(record(row), {}));
    for (const [index, platform] of (["android", "ios"] as const).entries()) {
      const direct = raw[index];
      const projected = fresh![platform]!;
      const otherPlatform = platform === "android" ? "ios" : "android";
      const merge = (activeView: typeof direct, otherView: typeof direct) => mergeSystemVariantViews({ templateId: "basic", active: { platform, view: activeView }, other: { platform: otherPlatform, view: otherView } }).view;
      expect(merge(projected, fresh![otherPlatform]!)).toEqual(merge(direct, raw[1 - index]));
      const slot = slotIdOf("bubble_me_1", platform);
      expect(direct.bubbleMarkers[slot]).toEqual(markers);
      expect(projected.bubbleMarkers[slot]).toBeUndefined();
      const toEdit = (view: typeof direct) => ({ geometry: view.bubbleGeometry[slot], markers: view.bubbleMarkers[slot], insets: view.bubbleInsets[slot], stretch: view.bubbleStretch[slot] });
      if (platform === "android") {
        expect(resolveAndroidNinePatchMarkers(toEdit(projected), markers, 80, 50)).toEqual(resolveAndroidNinePatchMarkers(toEdit(direct), markers, 80, 50));
      } else {
        const args = [{ top: 0, right: 0, bottom: 0, left: 0 }, { x: 0, y: 0 }, 1, { width: 80, height: 50 }] as const;
        expect(getIosCssValues(toEdit(projected), ...args)).toEqual(getIosCssValues(toEdit(direct), ...args));
      }
    }
  });
  it.each(["stale", "null", "broken", "schema"])("falls back for %s", async (kind) => {
    if (kind === "stale") state.bundle.role_draft_sigs = { android: "old", ios: null };
    if (kind === "null") state.bundle.role_draft = null;
    if (kind === "broken") state.bundle.role_draft = { schema: 1, base: "broken" };
    if (kind === "schema") state.bundle.role_draft_schema = 2;
    expect(await systemTemplateRepository.getFreshRoleViews("bundle-1")).toBeNull();
  });
  it.each([2, undefined])("rejects role_draft JSON schema %s even when the column schema and signatures are valid", async (schema) => {
    const draft = { ...(state.bundle.role_draft as Record<string, unknown>) };
    if (schema === undefined) delete draft.schema;
    else draft.schema = schema;
    state.bundle.role_draft = draft;
    expect(state.bundle.role_draft_schema).toBe(1);
    expect(await systemTemplateRepository.getFreshRoleViews("bundle-1")).toBeNull();
  });
});
