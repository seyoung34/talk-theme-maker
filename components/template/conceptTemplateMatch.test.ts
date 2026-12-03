import { describe, expect, it } from "vitest";
import { matchTemplatesByConcept, type TemplateMatchInput } from "@/components/template/conceptTemplateMatch";

const SAMPLE_TEMPLATES: TemplateMatchInput[] = [
  {
    id: "cat-ios",
    bundleId: "bundle-cat",
    title: "치즈 고양이 낮잠",
    description: "포근한 노란빛 고양이 테마",
    tags: ["고양이", "default", "_internal"],
  },
  {
    id: "cat-android",
    bundleId: "bundle-cat",
    title: "치즈 고양이 낮잠",
    description: "포근한 노란빛 고양이 테마",
    tags: ["고양이"],
  },
  {
    id: "rain-ios",
    bundleId: "bundle-rain",
    title: "비 오는 날 창가",
    description: "잔잔한 빗소리 느낌",
    tags: ["비", "창가", "차분"],
  },
  {
    id: "melon-ios",
    bundleId: "bundle-melon",
    title: "멜론소다",
    description: "청량한 초록빛 탄산",
    tags: ["멜론", "소다", "청량"],
  },
  {
    id: "night-ios",
    bundleId: "bundle-night",
    title: "밤하늘 별빛",
    description: "조용한 어둠과 별",
    tags: ["밤하늘", "별"],
  },
];

describe("matchTemplatesByConcept", () => {
  it("returns empty array for empty or stopword-only input", () => {
    expect(matchTemplatesByConcept("", SAMPLE_TEMPLATES)).toEqual([]);
    expect(matchTemplatesByConcept("   ", SAMPLE_TEMPLATES)).toEqual([]);
    expect(matchTemplatesByConcept("카카오톡 테마 느낌 만들어 줘", SAMPLE_TEMPLATES)).toEqual([]);
  });

  it("matches exact tag with Korean particle stripped", () => {
    const results = matchTemplatesByConcept("고양이가 졸고 있는 느낌", SAMPLE_TEMPLATES);
    expect(results.map((item) => item.id)).toEqual(["cat-ios"]);
    expect(results[0].score).toBeGreaterThanOrEqual(3);
  });

  it("matches compound word substring against tag and title", () => {
    const results = matchTemplatesByConcept("치즈고양이", SAMPLE_TEMPLATES);
    expect(results[0]?.id).toBe("cat-ios");
  });

  it("ignores default and underscore-prefixed tags", () => {
    const results = matchTemplatesByConcept("default internal", SAMPLE_TEMPLATES);
    expect(results).toEqual([]);
  });

  it("deduplicates by bundleId and caps at limit", () => {
    const many: TemplateMatchInput[] = [
      { id: "a", bundleId: "b1", title: "고양이 A", tags: ["고양이"] },
      { id: "a2", bundleId: "b1", title: "고양이 A2", tags: ["고양이"] },
      { id: "b", bundleId: "b2", title: "고양이 B", tags: ["고양이"] },
      { id: "c", bundleId: "b3", title: "고양이 C", tags: ["고양이"] },
      { id: "d", bundleId: "b4", title: "고양이 D", tags: ["고양이"] },
    ];
    const results = matchTemplatesByConcept("고양이", many, 3);
    expect(results.map((item) => item.id)).toEqual(["a", "b", "c"]);
  });

  it("filters out matches below threshold score 3", () => {
    const results = matchTemplatesByConcept("어둠", SAMPLE_TEMPLATES);
    expect(results).toEqual([]);
  });
});
