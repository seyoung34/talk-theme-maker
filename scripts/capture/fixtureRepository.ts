// Capture-only public-looking cards, backed by the shipped basic template.
import { localSystemTemplateRepository } from "@/lib/theme/systemTemplates/localRepository";
import type { SystemTemplateRecord, SystemTemplateSummary } from "@/lib/theme/systemTemplates/types";

import { getThemeSlots, getThemeTemplate } from "@/lib/theme/templates";
import { darkRoleColor, darkThemeSurface as surface } from "@/lib/theme/themeMode";

// 다크 시스템 템플릿에 등록하는 값(basic-v2 다크 패키지의 색상 토큰)과 말풍선 PNG.
const darkTokens: Record<string, string> = {
  main_background_color: "#111214", tab_background: "#17181B", chat_background_color: "#111214",
  chat_bubble_me_color: "#111111", chat_bubble_you_color: "#F5F6F7",
};
const darkBubbles = {
  myBubble: "capture-dark/theme_chatroom_bubble_me_01_image.png",
  myBubble2: "capture-dark/theme_chatroom_bubble_me_02_image.png",
  friendBubble: "capture-dark/theme_chatroom_bubble_you_01_image.png",
  friendBubble2: "capture-dark/theme_chatroom_bubble_you_02_image.png",
};

function darkColors(platform: "android" | "ios") {
  const surfaces = { main: surface, header: surface, top: surface, tab: surface, chat: surface,
    input: surface, passcode: surface, accent: getThemeTemplate("basic").accent };
  return Object.fromEntries(getThemeSlots(platform).filter(slot => slot.kind === "color")
    .map(slot => [slot.id, darkTokens[slot.role] ?? darkRoleColor(slot.role, surfaces)]));
}

const records: SystemTemplateRecord[] = ["기본 템플릿", "기본 템플릿 다크"].flatMap((title, index) =>
  (["android", "ios"] as const).map(platform => ({
    id: `capture-${index}-${platform}`, bundleId: `capture-${index}`, title,
    baseTemplateId: "basic", platform, status: "published", visibility: "public", pricingType: "free",
    tags: index === 0 ? ["default"] : [], createdAt: 1, updatedAt: 3 - index,
    overrides: { colors: index === 0 ? {} : darkColors(platform),
      uploads: {}, candidateSelections: {}, bubbleEdits: { geometry: {}, markers: {}, insets: {}, stretch: {}, designs: {} } },
  })));
const summaries: SystemTemplateSummary[] = records.map(record => ({ ...record,
  uploadCount: 0, colorCount: Object.keys(record.overrides.colors).length, colors: record.overrides.colors,
  candidateSelections: {}, uploadRefs: {},
  // 다크 카드만 다크 말풍선을 쓴다. 다크는 갤러리에 보이기만 하고 편집기에서 열지 않는다.
  previewMetadata: record.tags.includes("default") ? { colors: {}, refs: {} }
    : { colors: { chatBackground: "#111214", mainBackground: "#111214", tabBackground: "#17181B" }, refs: darkBubbles },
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
