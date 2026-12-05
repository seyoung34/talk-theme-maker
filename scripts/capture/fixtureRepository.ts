// Capture-only public-looking cards, backed by the shipped basic template.
import { localSystemTemplateRepository } from "@/lib/theme/systemTemplates/localRepository";
import type { SystemTemplateRecord, SystemTemplateSummary } from "@/lib/theme/systemTemplates/types";

const records: SystemTemplateRecord[] = ["기본 테마", "라벤더", "피치 크림"].flatMap((title, index) =>
  (["android", "ios"] as const).map(platform => ({
    id: `capture-${index}-${platform}`, bundleId: `capture-${index}`, title,
    baseTemplateId: "basic", platform, status: "published", visibility: "public", pricingType: "free",
    tags: index === 0 ? ["default"] : [], createdAt: 1, updatedAt: 3 - index,
    overrides: { colors: { [`${platform}-main-background-color`]: ["#F6F3EE", "#ECE4F5", "#FFE7DA"][index] },
      uploads: {}, candidateSelections: {}, bubbleEdits: { geometry: {}, markers: {}, insets: {}, stretch: {}, designs: {} } },
  })));
const summaries: SystemTemplateSummary[] = records.map(record => ({ ...record,
  uploadCount: 0, colorCount: 1, colors: record.overrides.colors,
  candidateSelections: {}, uploadRefs: {}, previewMetadata: { colors: record.overrides.colors, refs: {} },
}));
export const systemTemplateRepository = {
  ...localSystemTemplateRepository,
  async list() { return summaries; },
  async listPage() { return { items: summaries }; },
  async get(id: string) { return records.find(record => record.id === id) ?? null; },
  async getMetadata(id: string) {
    const record = records.find(record => record.id === id);
    return record ? { ...record, overrides: { ...record.overrides, uploadRefs: {} } } : null;
  },
};
