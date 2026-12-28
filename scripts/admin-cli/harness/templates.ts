import { createClient } from "@/lib/supabase/client";
import { createRoleTemplate } from "@/lib/theme/systemTemplates/createRoleTemplate";
import { systemTemplateRepository as repo } from "@/lib/theme/systemTemplates/supabaseRepository";
import type {
  SystemTemplateSaveInput,
  ThemeEditOverrides,
} from "@/lib/theme/systemTemplates/types";
import { buildSystemRoleDraft } from "@/lib/theme/role/systemStore/draft";
import type { SystemVariantRow } from "@/lib/theme/role/systemStore/classify";
import { computeVariantSig } from "@/lib/theme/role/systemStore/signature";
import { colorCandidateSelections } from "./colorSelections";

const bundles = "system_template_bundles",
  variants = "system_template_variants";
export async function templates() {
  const rows = [];
  for (let offset = 0; ; offset += 100) {
    const { data, error } = await createClient()
      .from(bundles)
      .select("*,system_template_variants(*)")
      .order("sort_order")
      .order("id")
      .range(offset, offset + 99);
    if (error) throw error;
    for (const { system_template_variants, ...bundle } of data)
      rows.push({ bundle, variants: system_template_variants });
    if (data.length < 100) return rows;
  }
}
export async function snapshot(id: string) {
  const { data, error } = await createClient()
    .from(bundles)
    .select("*,system_template_variants(*)")
    .eq("id", id)
    .single();
  if (error) throw error;
  const { system_template_variants, ...bundle } = data;
  return { bundle, variants: system_template_variants };
}
export async function createTemplate(input: { title: string; tags: string[] }) {
  return (await createRoleTemplate(createClient(), input)).bundleId;
}
export async function publishTemplate({
  id,
  status,
  visibility,
}: {
  id: string;
  status: "draft" | "published";
  visibility: "private" | "public";
}) {
  await repo.updatePublication(id, { status, visibility });
}
export async function regenerate(id: string) {
  await repo.regeneratePreviewMetadata(id, { retainPreviousStorage: true });
}
export async function compareUpdate({
  kind,
  id,
  updated_at,
  patch,
}: {
  kind: "bundle" | "variant";
  id: string;
  updated_at: string;
  patch: Record<string, unknown>;
}) {
  const { error } = await createClient()
    .from(kind === "bundle" ? bundles : variants)
    .update(patch)
    .eq("id", id)
    .eq("updated_at", updated_at)
    .select("id")
    .single();
  if (error) throw error;
}
export async function rebuild(id: string) {
  const current = await snapshot(id);
  const rows: SystemVariantRow[] = current.variants;
  const { draft } = buildSystemRoleDraft({ id }, rows);
  const sigs: Record<string, string | null> = { android: null, ios: null };
  for (const row of rows) sigs[row.platform] = await computeVariantSig(row);
  await compareUpdate({
    kind: "bundle",
    id,
    updated_at: current.bundle.updated_at,
    patch: {
      role_draft: draft,
      role_draft_schema: 1,
      role_draft_sigs: sigs,
      role_draft_built_by: "admin-cli@1",
      role_draft_updated_at: new Date().toISOString(),
    },
  });
}
type Save = Pick<
  SystemTemplateSaveInput,
  | "id"
  | "bundleId"
  | "title"
  | "tags"
  | "platform"
  | "pricingType"
  | "creditCost"
  | "priceAmount"
  | "description"
> &
  Pick<ThemeEditOverrides, "colors" | "bubbleEdits"> & {
    files: { slot: string; name: string; base64: string; id: string }[];
  };
export async function saveTemplate({
  files,
  colors,
  bubbleEdits,
  ...input
}: Save) {
  const uploads: ThemeEditOverrides["uploads"] = {},
    candidateSelections: ThemeEditOverrides["candidateSelections"] = colorCandidateSelections(input.platform, colors);
  for (const { slot, name, base64, id } of files) {
    const file = new File(
      [Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))],
      name,
      { type: "image/png" },
    );
    uploads[slot] = [{ file, id }];
    candidateSelections[slot] = id;
  }
  await repo.save({
    ...input,
    retainPreviousStorage: true,
    baseTemplateId: "basic",
    status: "draft",
    visibility: "private",
    overrides: { colors, bubbleEdits, uploads, candidateSelections },
  });
}
