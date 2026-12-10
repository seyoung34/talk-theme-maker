import { describe, expect, it } from "vitest";
import { existsSync } from "node:fs";
import { aiPromptTemplates } from "./aiPromptTemplates";
import { engineStyleTemplateIds, isEngineStyleTemplateId } from "./engineResult/styleTemplates";

describe("AI prompt template catalog", () => {
  it("provides three unique plain prompt records with local thumbnails and selectable subjects", () => {
    expect(aiPromptTemplates).toHaveLength(3);
    expect(new Set(aiPromptTemplates.map((item) => item.id)).size).toBe(3);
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
