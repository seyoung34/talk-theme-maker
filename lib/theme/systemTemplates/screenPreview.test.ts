// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { findUnsignedPreviewAssets, generatePreviewScreens } from "@/lib/theme/systemTemplates/screenPreview";
import { createRecordPreviewVisual, emptyPreviewRecord } from "@/components/template/userTemplateVisual";
import { chatListPreviewRows, friendBirthdayRows } from "@/lib/theme/systemTemplates/previewScreenData";
import type { TemplatePreviewVisual } from "@/lib/theme/systemTemplates/preview";

const background = "system-templates/x/main-background.png";
const bubble = "system-templates/x/bubble-me-1.png";

/**
 * 미리보기를 굽지 **말아야** 하는 조건.
 *
 * 구운 화면은 업로드되는 순간 갤러리가 영구히 우선한다. 그래서 "일부만 있는 상태로 구우면"
 * 실제 테마와 다른 미리보기가 굳어 버린다 — 다시 구울 때까지 아무도 모른다.
 * 반대로 굽지 않으면 모달이 원본을 받아 그리는 폴백으로 떨어질 뿐이다. 느리지만 정확하다.
 * **의심스러우면 굽지 않는다**가 이 경로의 기본값이다.
 */
describe("findUnsignedPreviewAssets", () => {
  it("서명이 빠진 경로를 집어낸다", () => {
    expect(findUnsignedPreviewAssets([background, bubble], { [background]: "https://signed/bg" })).toEqual([bubble]);
  });

  it("전부 서명됐으면 비어 있다", () => {
    expect(findUnsignedPreviewAssets([background, bubble], { [background]: "a", [bubble]: "b" })).toEqual([]);
  });

  it("서명 결과가 통째로 비면 기대한 경로 전부를 돌려준다", () => {
    // 서명 호출이 실패해 빈 맵으로 떨어진 경우. 이대로 구우면 색만 남은 화면이 만들어진다.
    expect(findUnsignedPreviewAssets([background, bubble], {})).toEqual([background, bubble]);
  });

  it("기대한 경로가 없으면 막지 않는다", () => {
    // 업로드 에셋이 없는 템플릿은 색만으로 구워도 맞다.
    expect(findUnsignedPreviewAssets([], {})).toEqual([]);
  });

  it("빈 문자열이 들어와도 서명된 것으로 보지 않는다", () => {
    expect(findUnsignedPreviewAssets([background], { [background]: "" })).toEqual([background]);
  });
});

describe("generatePreviewScreens", () => {
  it("2D 컨텍스트를 쓸 수 없으면 굽지 않고 빈 결과를 준다", async () => {
    // happy-dom에는 canvas 2D가 없다. 이미지를 받기 전에 끝나야 하고, 던지면 안 된다 —
    // 던지면 저장과 일괄 재생성 전체가 멈춘다.
    await expect(generatePreviewScreens({} as TemplatePreviewVisual)).resolves.toEqual({});
  });
});

describe("구운 화면의 고정 요소", () => {
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  /** 그린 글자와 채운 도형의 색을 순서대로 적는 2D 컨텍스트. */
  function record(messageWidth = 5) {
    const texts: Array<{ text: string; color: string; x: number; y: number }> = [];
    const fills: string[] = [];
    const strokes: string[] = [];
    const rects: Array<{ color: string; y: number }> = [];
    const context = new Proxy({} as Record<string, unknown>, {
      get(target, key: string) {
        if (key in target) return target[key];
        if (key === "measureText") return (text: string) => ({ width: text.length * (text.startsWith("오늘") ? messageWidth : 5) });
        if (key === "fillText") return (text: string, x: number, y: number) => texts.push({ text, color: String(target.fillStyle), x, y });
        if (key === "fill") return () => fills.push(String(target.fillStyle));
        if (key === "stroke") return () => strokes.push(String(target.strokeStyle));
        if (key === "fillRect") return (_x: number, y: number) => rects.push({ color: String(target.fillStyle), y });
        return () => undefined;
      },
    });
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(context as never);
    vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((done) => done(new Blob(["x"])));
    vi.stubGlobal("Path2D", class {});
    return { texts, fills, strokes, rects };
  }

  it("너비를 넘는 일반 말풍선은 줄을 나누고 시각을 화면 안에 둔다", async () => {
    const { texts } = record(20);
    const visual = createRecordPreviewVisual(emptyPreviewRecord("android"));
    await generatePreviewScreens({ ...visual, mainBackgroundImage: undefined, chatBackgroundImage: undefined, tabIcons: {}, tabBackgroundImage: undefined,
      profileImage: undefined, profileImage2: undefined, profileImage3: undefined, myBubbleImage: undefined, myBubbleImage2: undefined, friendBubbleImage: undefined, friendBubbleImage2: undefined });
    const start = texts.findIndex(({ text }) => text.startsWith("오늘 저녁 뭐"));
    expect(texts[start].text + texts[start + 1].text).toBe("오늘 저녁 뭐 먹지 ㅋㅋ");
    expect(texts[start + 1].y).toBeGreaterThan(texts[start].y);
    expect(texts[start + 2].text).toBe("5:41");
    expect(texts[start + 2].x + 20).toBeLessThanOrEqual(250);
  });

  it.each(["ios", "android"] as const)("모달 DOM과 같은 배지 색·제목·입력 안내를 쓰고 메시지를 위에서부터 쌓는다 (%s)", async (platform) => {
    const { texts, fills } = record();
    const visual: TemplatePreviewVisual = {
      ...createRecordPreviewVisual(emptyPreviewRecord(platform)),
      unreadColor: "#123456", mainBackgroundImage: undefined, chatBackgroundImage: undefined, tabBackgroundImage: undefined,
      profileImage: undefined, profileImage2: undefined, profileImage3: undefined, tabIcons: {},
      myBubbleImage: undefined, myBubbleImage2: undefined, friendBubbleImage: undefined, friendBubbleImage2: undefined,
      chatBackgroundColor: "#111111",
      titleColor: "#a00001", descriptionColor: "#a00002", paragraphColor: "#a00003", sectionTitleColor: "#a00004",
    };
    expect(Object.keys(await generatePreviewScreens(visual))).toHaveLength(4);

    // 두 화면의 탭바 배지 2개씩과 채팅 목록 배지 2개. 테마의 안읽음 색은 어디에도 쓰지 않는다.
    expect(fills.filter((color) => color === "#ff6b37")).toHaveLength(6);
    expect(fills).not.toContain("#123456");
    // 어두운 배경에서는 제목이 흰색이다.
    expect(texts.find(({ text }) => text === "채팅방")).toMatchObject({ color: "#FFFFFF" });
    expect(texts.some(({ text }) => text === "사용자 입력")).toBe(true);
    expect(texts.some(({ text }) => text === "762")).toBe(platform === "ios");
    // 이름은 제목, 상태 메시지는 설명, 채팅 목록의 메시지·시각은 본문 색이다(편집기와 같다).
    const colorOf = (text: string) => texts.find((entry) => entry.text === text)?.color;
    expect([colorOf("수아"), colorOf(friendBirthdayRows[0].sub), colorOf("생일인 친구 4")]).toEqual(["#a00001", "#a00002", "#a00004"]);
    expect([colorOf(chatListPreviewRows[0].name), colorOf(chatListPreviewRows[0].message), colorOf(chatListPreviewRows[0].time)]).toEqual(["#a00001", "#a00003", "#a00003"]);
    const first = texts.find(({ text }) => text === "오늘 저녁 뭐 먹지 ㅋㅋ")!;
    const last = texts.find(({ text }) => text === "6시에 보자!")!;
    expect(first.x).toBe(22); // 좌우 여백 12 + 말풍선 안쪽 10
    expect(texts.filter(({ text }) => text === "내 프로필")).toHaveLength(2);
    expect(texts.filter(({ text }) => text === "기본 프로필 사진")).toHaveLength(1);
    expect(texts.find(({ text }) => text === "5:41")!.x).toBeGreaterThan(first.x);
    expect(texts.find(({ text }) => text === "5:42")!.x).toBeLessThan(last.x);
    expect(first.y).toBeGreaterThan(60);
    expect(first.y).toBeLessThan(90);
    expect(last.y).toBeGreaterThan(first.y);
  });

  it.each(["ios", "android"] as const)("상단 헤더는 편집기 프리뷰처럼 메인 배경 위에 이름 색·헤더 글자색을 쓴다 (%s)", async (platform) => {
    const { texts, strokes, rects } = record();
    const visual: TemplatePreviewVisual = {
      ...createRecordPreviewVisual(emptyPreviewRecord(platform)),
      mainBackgroundImage: undefined, chatBackgroundImage: undefined, tabBackgroundImage: undefined, tabIcons: {},
      profileImage: undefined, profileImage2: undefined, profileImage3: undefined,
      myBubbleImage: undefined, myBubbleImage2: undefined, friendBubbleImage: undefined, friendBubbleImage2: undefined,
      titleColor: "#a00001", mainHeaderForegroundColor: "#a00002", mainBackgroundColor: "#a00003",
      mainHeaderColor: platform === "ios" ? "transparent" : "#a00004",
    };
    await generatePreviewScreens(visual);

    // 맨 위(y=0)에 헤더 배경색을 덮지 않는다. Android의 헤더 배경색은 칩 줄 뒤에만 깔린다.
    expect(rects.filter(({ color, y }) => color === "#a00004" && y === 0)).toEqual([]);
    expect(rects.filter(({ color }) => color === "#a00004")).toHaveLength(platform === "android" ? 1 : 0);
    const colorOf = (text: string) => texts.find((entry) => entry.text === text)?.color;
    expect(colorOf("내 프로필")).toBe(platform === "ios" ? "#a00001" : "#a00002");
    // 하단 탭에도 "채팅"이 있어 헤더 높이(38)의 가운데로 고른다.
    expect(texts.find((entry) => entry.text === "채팅" && entry.y === 19)?.color).toBe("#a00002");
    // 친구 탭 아이콘 4개와 채팅 탭 아이콘 2개.
    expect(strokes.filter((color) => color === "#a00001").length > 0).toBe(platform === "ios");
    expect(strokes.filter((color) => color === "#a00002").length > 0).toBe(platform === "android");
  });
});
