"use client";
import { useEffect, useState } from "react";
import { DEFAULT_AI_PROMPT_TEMPLATES, type AiPromptTemplate } from "@/lib/theme/aiPromptTemplates";
import { isEngineStyleTemplateId } from "@/lib/theme/engineResult/styleTemplates";
export function parseAiTemplateCards(payload: unknown): AiPromptTemplate[] {
  if (!payload || typeof payload !== "object" || !("templates" in payload) || !Array.isArray(payload.templates)) throw new Error("Invalid template list");
  const seen = new Set<string>();
  return payload.templates.flatMap((value: unknown) => {
    if (!value || typeof value !== "object") return [];
    const card = value as Record<string, unknown>;
    if (typeof card.slug !== "string" || !/^[a-z0-9][a-z0-9-]{1,39}$/.test(card.slug) || seen.has(card.slug)
      || typeof card.title !== "string" || !card.title.trim() || [...card.title].length > 40
      || typeof card.promptKo !== "string" || !card.promptKo.trim() || [...card.promptKo].length > 500
      || typeof card.subjectHighlight !== "string" || !card.promptKo.includes(card.subjectHighlight)
      || typeof card.thumbnailUrl !== "string" || !(card.thumbnailUrl.startsWith("/images/ai-templates/") || /^https:\/\//.test(card.thumbnailUrl))) return [];
    seen.add(card.slug);
    return [{ id: card.slug, title: card.title, promptKo: card.promptKo, subjectHighlight: card.subjectHighlight, thumbnail: card.thumbnailUrl, styleTemplateId: isEngineStyleTemplateId(card.styleTemplateId) ? card.styleTemplateId : undefined }];
  });
}
/** `initialTemplates` is the raw public list rendered on the server (same shape as the API). `loading` is true only while the first client fetch is pending. */
export function useAiTemplates(enabled: boolean, initialTemplates?: readonly unknown[] | null) {
  const [initial] = useState<AiPromptTemplate[] | null>(() => {
    if (!initialTemplates) return null;
    try { return parseAiTemplateCards({ templates: initialTemplates }); } catch { return null; }
  });
  const [cards, setCards] = useState<readonly AiPromptTemplate[] | null>(initial);
  useEffect(() => {
    if (!enabled || initial) return;
    const controller = new AbortController();
    let active = true;
    const timeout = setTimeout(() => controller.abort(), 5000);
    void fetch("/api/ai-templates", { signal: controller.signal }).then(async response => {
      if (!response.ok) throw new Error("Unavailable");
      const items = parseAiTemplateCards(await response.json());
      if (active) setCards(items);
    }).catch(() => { if (active) setCards(DEFAULT_AI_PROMPT_TEMPLATES); }).finally(() => clearTimeout(timeout));
    return () => { active = false; clearTimeout(timeout); controller.abort(); };
  }, [enabled, initial]);
  return { cards: cards ?? [], loading: cards === null };
}