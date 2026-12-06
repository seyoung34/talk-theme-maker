export type TemplateMatchInput = {
  id: string;
  title: string;
  description?: string;
  tags: readonly string[];
  bundleId?: string;
};

export type TemplateMatchResult = {
  id: string;
  score: number;
};

const PARTICLE_SUFFIX_RE = /(으로|에서|이랑|은|는|이|가|을|를|의|로|와|과|에|랑|도)$/;
const STOPWORDS = new Set([
  "테마",
  "카톡",
  "카카오톡",
  "느낌",
  "스타일",
  "분위기",
  "만들어",
  "줘",
]);
const NON_WORD_RE = /[^\p{L}\p{N}\s]/gu;
const MIN_MATCH_SCORE = 3;

function normalizeText(value: string): string {
  return value.normalize("NFC").toLowerCase().replace(NON_WORD_RE, " ").replace(/\s+/g, " ").trim();
}

function tokenizeConcept(concept: string): { normalized: string; tokens: string[] } {
  const normalized = normalizeText(concept);
  if (!normalized) return { normalized: "", tokens: [] };

  const rawTokens = normalized.split(" ");
  const tokens: string[] = [];
  for (const raw of rawTokens) {
    if (!raw) continue;
    const stripped = raw.length >= 2 ? raw.replace(PARTICLE_SUFFIX_RE, "") : raw;
    const candidate = stripped || raw;
    if (STOPWORDS.has(candidate)) continue;
    tokens.push(candidate);
  }
  return { normalized, tokens };
}

function isPublicMatchTag(tag: string): boolean {
  const trimmed = tag.trim();
  return Boolean(trimmed) && trimmed !== "default" && !trimmed.startsWith("_");
}

function scoreTemplate(
  template: TemplateMatchInput,
  conceptNormalized: string,
  conceptCompact: string,
  tokens: readonly string[],
): number {
  let score = 0;
  const tokenSet = new Set(tokens);

  for (const rawTag of template.tags) {
    if (!isPublicMatchTag(rawTag)) continue;
    const tag = normalizeText(rawTag);
    if (!tag) continue;
    if (tokenSet.has(tag)) {
      score += 3;
    } else if (tag.length >= 2 && (conceptNormalized.includes(tag) || conceptCompact.includes(tag.replace(/\s+/g, "")))) {
      score += 2;
    }
  }

  const titleNorm = normalizeText(template.title);
  if (titleNorm) {
    const titleCompact = titleNorm.replace(/\s+/g, "");
    const titleMatched = tokens.some(
      (token) =>
        token.length >= 2 &&
        (titleNorm.split(" ").includes(token) || titleNorm.includes(token) || titleCompact.includes(token)),
    );
    if (titleMatched) score += 2;
  }

  const descNorm = template.description ? normalizeText(template.description) : "";
  if (descNorm) {
    const descCompact = descNorm.replace(/\s+/g, "");
    const descMatched = tokens.some(
      (token) => token.length >= 2 && (descNorm.includes(token) || descCompact.includes(token)),
    );
    if (descMatched) score += 1;
  }

  return score;
}

/**
 * 사용자 컨셉 문장과 시스템 템플릿(태그·제목·설명)을 가볍게 매칭해 상위 N개를 반환한다.
 */
export function matchTemplatesByConcept(
  concept: string,
  templates: readonly TemplateMatchInput[],
  limit = 3,
): TemplateMatchResult[] {
  const { normalized, tokens } = tokenizeConcept(concept);
  if (!normalized || tokens.length === 0 || limit <= 0) return [];

  const compact = normalized.replace(/\s+/g, "");
  const ranked: Array<{ id: string; bundleKey: string; score: number; order: number }> = [];

  templates.forEach((template, order) => {
    const score = scoreTemplate(template, normalized, compact, tokens);
    if (score < MIN_MATCH_SCORE) return;
    ranked.push({
      id: template.id,
      bundleKey: template.bundleId ?? template.id,
      score,
      order,
    });
  });

  ranked.sort((a, b) => b.score - a.score || a.order - b.order);

  const seenBundles = new Set<string>();
  const results: TemplateMatchResult[] = [];
  for (const item of ranked) {
    if (seenBundles.has(item.bundleKey)) continue;
    seenBundles.add(item.bundleKey);
    results.push({ id: item.id, score: item.score });
    if (results.length >= limit) break;
  }

  return results;
}
