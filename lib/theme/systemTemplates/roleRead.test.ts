import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildSystemRoleDraft } from "@/lib/theme/role/systemStore/draft";
import { computeVariantSig } from "@/lib/theme/role/systemStore/signature";
import { makeRow } from "@/lib/theme/role/systemStore/testFixtures";
import { mergeSystemVariantViews, systemVariantToThemeDraft } from "@/lib/theme/role/systemVariantMerge";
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
  it.each(["stale", "null", "broken", "schema"])("falls back for %s", async (kind) => {
    if (kind === "stale") state.bundle.role_draft_sigs = { android: "old", ios: null };
    if (kind === "null") state.bundle.role_draft = null;
    if (kind === "broken") state.bundle.role_draft = { schema: 1, base: "broken" };
    if (kind === "schema") state.bundle.role_draft_schema = 2;
    expect(await systemTemplateRepository.getFreshRoleViews("bundle-1")).toBeNull();
  });
});
