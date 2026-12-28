import { beforeEach, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { applyAutoColorRecommendations, buildAutoColorRecommendations } from "@/components/project/autoColorRecommendations";
import { normalizeLegacyColorOverrides } from "@/lib/theme/project/legacyOverrides";
import { getResolvedColor } from "@/lib/theme/project/state";
import { getThemeSlots, getThemeTemplate } from "@/lib/theme/templates";
import { saveTemplate } from "./harness/templates";

const save = vi.hoisted(() => vi.fn());
vi.mock("@/lib/theme/systemTemplates/supabaseRepository", () => ({
  systemTemplateRepository: { save },
}));
vi.mock("@/lib/supabase/client", () => ({ createClient: vi.fn() }));

const manifest = JSON.parse(
  readFileSync(new URL("./manifests/basic-dark.json", import.meta.url), "utf8"),
);
const noPalettes = {
  mainActive: false,
  main: null,
  chatActive: false,
  chat: null,
  passcodeActive: false,
  passcode: null,
  bubbleMe: null,
  bubbleYou: null,
};

beforeEach(() => save.mockReset());

/**
 * 편집기가 열렸을 때 슬롯에 보이는 색: 옛 저장본 정리 → 자동색 적용. 이미지 팔레트 없이 배경색만으로 계산한다.
 * 기준색과 같은 파생 슬롯은 저장값 없이 연동으로 같은 색이 되므로, 저장값이 아니라 해석한 색을 읽는다.
 */
function shown(platform, stored, selections) {
  const slots = getThemeSlots(platform);
  const template = getThemeTemplate("basic");
  const { colors, candidateSelections } = normalizeLegacyColorOverrides(platform, stored, selections, {
    templateId: "basic",
    template,
    slots,
  });
  const recommendations = buildAutoColorRecommendations(
    { slots, template, templateId: "basic", colors, candidateSelections },
    noPalettes,
  );
  const applied = applyAutoColorRecommendations(slots, colors, candidateSelections, recommendations);
  return Object.fromEntries(
    Object.keys(stored).map((id) => [
      id,
      getResolvedColor(slots.find((slot) => slot.id === id), applied, candidateSelections, "basic", template, slots),
    ]),
  );
}

it.each(["android", "ios"])(
  "%s: 저장한 지정색은 편집기를 열어도 자동색으로 덮이지 않는다",
  async (platform) => {
    const colors = Object.fromEntries(
      getThemeSlots(platform)
        .filter((slot) => slot.kind === "color")
        .map((slot) => [slot.id, manifest.colors[slot.role][platform]]),
    );
    await saveTemplate({ platform, colors, files: [], bubbleEdits: {}, title: "dark", tags: [] });
    const { overrides } = save.mock.calls[0][0];

    expect(shown(platform, overrides.colors, overrides.candidateSelections)).toEqual(colors);
    // 선택값이 없으면 덮인다. 위 단언이 빈 통과가 아니라는 대조군이다.
    const lost = shown(platform, overrides.colors, {});
    expect(Object.keys(colors).filter((id) => lost[id] !== colors[id]).length).toBeGreaterThan(10);
  },
);
