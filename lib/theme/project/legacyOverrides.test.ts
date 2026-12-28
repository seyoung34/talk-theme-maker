import { describe, expect, it } from "vitest";
import { normalizeLegacyColorOverrides, normalizeLegacyThemeDraft } from "@/lib/theme/project/legacyOverrides";
import { autoMainPaletteCandidateId } from "@/lib/theme/autoColor";
import { createEmptyThemeDraft } from "@/lib/theme/project/draft";
import { getThemeSlots, getThemeTemplate } from "@/lib/theme/templates";
import type { ThemePlatform, ThemeResourceRole } from "@/lib/theme/types";

const templateId = "basic" as const;
const template = getThemeTemplate(templateId);

function context(platform: ThemePlatform) {
  return { templateId, template, slots: getThemeSlots(platform) };
}

function slotId(platform: ThemePlatform, role: ThemeResourceRole) {
  const slot = getThemeSlots(platform).find((candidate) => candidate.role === role);
  if (!slot) throw new Error(`${platform} 슬롯 없음: ${role}`);
  return slot.id;
}

/**
 * 저장본에 굳어 있는 파생 색을 연동으로 되돌리는 계약.
 *
 * 사용자가 고를 수 있는 시작점이 시스템 템플릿뿐이라, 불러오기에서 풀지 않으면 눌림 색
 * 연동이 아무에게도 닿지 않는다. 실제 DB의 기본 템플릿이 정확히 이 상태였다.
 */
describe("normalizeLegacyColorOverrides - 파생 색 연동 복원", () => {
  const titlePressed = slotId("android", "main_title_pressed_color");
  const title = slotId("android", "main_title_color");

  it("자동 맞춤 잔재가 남은 눌림 색은 값이 달라도 해제한다", () => {
    // 옛 눌림 레시피는 중간 회색을 **밝게** 밀었다. 지금 변환은 밝기로 판정해 어둡게 민다.
    // 값이 다르다고 유지하면 그 옛 버그가 저장본에 영원히 남는다.
    const { colors, candidateSelections } = normalizeLegacyColorOverrides(
      "android",
      { [title]: "#1F2937", [titlePressed]: "#8E959C" },
      { [title]: autoMainPaletteCandidateId, [titlePressed]: autoMainPaletteCandidateId },
      context("android"),
    );
    expect(colors[titlePressed]).toBeUndefined();
    expect(colors[title]).toBe("#1F2937");
    expect(candidateSelections[titlePressed]).toBeUndefined();
    expect(candidateSelections[title]).toBe(autoMainPaletteCandidateId);
  });

  it("Android 파생 슬롯은 고정 색이 없어도 오래된 자동 선택 표시를 지운다", () => {
    const { candidateSelections } = normalizeLegacyColorOverrides(
      "android",
      {},
      { [titlePressed]: autoMainPaletteCandidateId },
      context("android"),
    );
    expect(candidateSelections[titlePressed]).toBeUndefined();
  });

  it("잔재가 없어도 값이 계산 결과와 같으면 해제한다", () => {
    const { colors } = normalizeLegacyColorOverrides(
      "android",
      { [title]: "#1F2937", [titlePressed]: "#3A434F" },
      {},
      context("android"),
    );
    expect(colors[titlePressed]).toBeUndefined();
  });

  it("대소문자가 달라도 같은 값으로 본다", () => {
    const { colors } = normalizeLegacyColorOverrides(
      "android",
      { [title]: "#1F2937", [titlePressed]: "#3a434f" },
      {},
      context("android"),
    );
    expect(colors[titlePressed]).toBeUndefined();
  });

  it("잔재도 없고 값도 다르면 작성자가 고른 색으로 보고 유지한다", () => {
    const { colors } = normalizeLegacyColorOverrides(
      "android",
      { [title]: "#1F2937", [titlePressed]: "#FF0000" },
      {},
      context("android"),
    );
    expect(colors[titlePressed]).toBe("#FF0000");
  });

  it("파생 규칙이 없는 슬롯은 건드리지 않는다", () => {
    const background = slotId("android", "main_background_color");
    const { colors } = normalizeLegacyColorOverrides(
      "android",
      { [background]: "#123456" },
      { [background]: autoMainPaletteCandidateId },
      context("android"),
    );
    expect(colors[background]).toBe("#123456");
  });

  it("iOS도 자동 잔재로 판별된다 - 표시를 지우기 전에 판단해야 한다", () => {
    // iOS는 이 함수가 자동 표시를 **제거**한다. 복원을 그 뒤에 하면 근거가 사라져
    // 같은 템플릿인데 안드로이드만 풀리고 iOS는 옛 값이 남는다.
    const iosPressed = slotId("ios", "main_title_pressed_color");
    const iosTitle = slotId("ios", "main_title_color");
    const { colors, candidateSelections } = normalizeLegacyColorOverrides(
      "ios",
      { [iosTitle]: "#1F2937", [iosPressed]: "#8E959C" },
      { [iosPressed]: autoMainPaletteCandidateId },
      context("ios"),
    );
    expect(colors[iosPressed]).toBeUndefined();
    expect(candidateSelections[iosPressed]).toBeUndefined();
  });

  it("현재 iOS 자동 레시피 슬롯의 자동 선택은 보존한다", () => {
    const iosTitle = slotId("ios", "main_title_color");
    const iosTabBackground = slotId("ios", "tab_background");
    const { candidateSelections } = normalizeLegacyColorOverrides(
      "ios",
      {},
      { [iosTitle]: autoMainPaletteCandidateId, [iosTabBackground]: autoMainPaletteCandidateId },
      context("ios"),
    );
    expect(candidateSelections[iosTitle]).toBe(autoMainPaletteCandidateId);
    expect(candidateSelections[iosTabBackground]).toBe(autoMainPaletteCandidateId);
  });

  it("오래된 저장본에서 누락된 자동 색상 선택을 복원한다", () => {
    const iosDescription = slotId("ios", "main_description_color");
    const iosTabBackground = slotId("ios", "tab_background");
    const { candidateSelections } = normalizeLegacyColorOverrides(
      "ios",
      { [iosDescription]: "#7F878F" },
      {},
      context("ios"),
    );

    expect(candidateSelections[iosDescription]).toBe(autoMainPaletteCandidateId);
    expect(candidateSelections[iosTabBackground]).toBe(autoMainPaletteCandidateId);
  });

  it("자동 저장·복구 초안도 런타임 승격과 legacy 연동 복원을 함께 적용한다", () => {
    const draft = createEmptyThemeDraft();
    const normalized = normalizeLegacyThemeDraft("android", templateId, {
      ...draft,
      colors: { [title]: "#1F2937", [titlePressed]: "#8E959C" },
      candidateSelections: { [titlePressed]: autoMainPaletteCandidateId },
      bubbleGeometry: undefined,
      bubbleFlipX: undefined,
    });

    expect(normalized.colors[titlePressed]).toBeUndefined();
    expect(normalized.candidateSelections[titlePressed]).toBeUndefined();
    expect(normalized.bubbleGeometry).toEqual({});
    expect(normalized.bubbleFlipX).toEqual({});
  });
});

/**
 * 슬롯에 `autoColorRecipe`가 **나중에 붙는** 경우.
 *
 * 저장 시점에는 자동 대상이 아니어서 `getInitialSlotCandidateSelections`가 기본 후보 id를 적어
 * 뒀다. 그 값을 그대로 두면 새 레시피가 영영 켜지지 않는다 — 입력바가 채팅방 배경을 따라가게
 * 되면서 실제로 이 상황이 생겼고, 열어 보면 입력바만 옛 기본색에 머물고 거기서 파생되는
 * 전송·메뉴 색까지 함께 굳었다.
 */
describe("normalizeLegacyColorOverrides - 레시피가 나중에 붙은 슬롯", () => {
  it.each(["notification_background_color", "notification_text_color", "direct_share_background_color", "direct_share_text_color"] as const)("iOS shared recipe migration preserves manual %s", (role) => {
    const id = slotId("ios", role);
    const selections = { [id]: `${id}:base` };
    const automatic = normalizeLegacyColorOverrides("ios", {}, selections, context("ios"));
    expect(automatic.candidateSelections[id]).toBe(autoMainPaletteCandidateId);
    const manual = normalizeLegacyColorOverrides("ios", { [id]: "#123456" }, selections, context("ios"));
    expect(manual.colors[id]).toBe("#123456");
    expect(manual.candidateSelections[id]).toBe(`${id}:base`);
  });

  const inputBackground = slotId("android", "chat_input_background_color");

  const normalize = (colors: Record<string, string | undefined>, selections: Record<string, string | undefined>) =>
    normalizeLegacyColorOverrides("android", colors, selections, context("android"));

  const defaultCandidateId = `${inputBackground}:base`;

  it("기본 후보 id만 적힌 저장본을 자동 연동으로 올린다", () => {
    const { candidateSelections } = normalize({}, { [inputBackground]: defaultCandidateId });

    expect(candidateSelections[inputBackground]).toBe(autoMainPaletteCandidateId);
  });

  it("직접 지정한 색이 있으면 손대지 않는다", () => {
    // `changeColor`는 색을 `colors`에 쓰고 선택은 기본 후보로 되돌린다. 저장된 색이 그 증거다.
    const { colors, candidateSelections } = normalize(
      { [inputBackground]: "#123456" },
      { [inputBackground]: defaultCandidateId },
    );

    expect(candidateSelections[inputBackground]).toBe(defaultCandidateId);
    expect(colors[inputBackground]).toBe("#123456");
  });

  it("팔레트 스와치를 고른 저장본도 손대지 않는다", () => {
    // 스와치를 고르면 선택 id 자체가 기본 후보가 아니다.
    const paletteId = `${inputBackground}:palette:#123456`;
    const { candidateSelections } = normalize({}, { [inputBackground]: paletteId });

    expect(candidateSelections[inputBackground]).toBe(paletteId);
  });

  it("선택이 아예 없던 저장본은 기존대로 자동 연동으로 올린다", () => {
    expect(normalize({}, {}).candidateSelections[inputBackground]).toBe(autoMainPaletteCandidateId);
  });
});

describe("normalizeLegacyColorOverrides - 선택값 없이 색만 저장된 이름 색", () => {
  it.each(["notification_name_color", "direct_share_name_color"] as const)("iOS %s의 지정색을 유지한다", (role) => {
    const id = slotId("ios", role);
    const { colors, candidateSelections } = normalizeLegacyColorOverrides("ios", { [id]: "#F5F6F7" }, {}, context("ios"));
    expect(colors[id]).toBe("#F5F6F7");
    expect(candidateSelections[id]).toBe(`${id}:base`);
  });

  it.each(["notification_name_color", "direct_share_name_color"] as const)("색이 없으면 iOS %s은 자동으로 연결한다", (role) => {
    const id = slotId("ios", role);
    expect(normalizeLegacyColorOverrides("ios", {}, {}, context("ios")).candidateSelections[id]).toBe(autoMainPaletteCandidateId);
  });
});

describe("normalizeLegacyColorOverrides - 잠금화면 글자색", () => {
  it.each(["ios", "android"] as const)("%s: 선택값 없이 저장된 색은 지키고, 없으면 자동으로 연결한다", (platform) => {
    for (const role of ["passcode_color", "passcode_keypad_color"] as const) {
      const id = slotId(platform, role);
      const kept = normalizeLegacyColorOverrides(platform, { [id]: "#123456" }, {}, context(platform));
      expect(kept.colors[id]).toBe("#123456");
      expect(kept.candidateSelections[id]).toBe(`${id}:base`);
      expect(normalizeLegacyColorOverrides(platform, {}, {}, context(platform)).candidateSelections[id]).toBe(autoMainPaletteCandidateId);
    }
  });
});
