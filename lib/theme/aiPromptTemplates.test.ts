import { describe, expect, it } from "vitest";
import { existsSync } from "node:fs";
import { aiPromptTemplates } from "./aiPromptTemplates";
import { engineStyleTemplateIds, isEngineStyleTemplateId } from "./engineResult/styleTemplates";

describe("AI prompt template catalog", () => {
  it("provides three unique (paper is hidden) plain prompt records with local thumbnails and selectable subjects", () => {
    expect(aiPromptTemplates).toHaveLength(3);
    expect(new Set(aiPromptTemplates.map((item) => item.id)).size).toBe(3);
    expect(aiPromptTemplates.map((item) => item.id)).not.toContain("paper");
    for (const item of aiPromptTemplates) {
      expect(item.promptKo.length).toBeGreaterThanOrEqual(40);
      expect(item.promptKo.length).toBeLessThanOrEqual(80);
      expect(item.promptKo).toContain(item.subjectHighlight);
      expect(existsSync(`public${item.thumbnail}`)).toBe(true);
      expect(item.styleTemplateId).toBeDefined();
      expect(isEngineStyleTemplateId(item.styleTemplateId)).toBe(true);
      expect(engineStyleTemplateIds).toContain(item.styleTemplateId);
    }
  });
});

it.each(["pixel", "glossy-3d"])("uses the cat subject shown in the %s card thumbnail", (id) => {
  const card = aiPromptTemplates.find((template) => template.id === id);
  expect(card?.subjectHighlight).toBe("고양이");
  expect(card?.promptKo).toContain("고양이");
  expect(card?.promptKo).not.toContain("강아지");
});
