import { describe, expect, it } from "vitest";
import { createSystemTemplatePreviewVisual, getCorePreviewImageUrls, resolvePreviewUploadPath, type TemplatePreviewVisual } from "@/lib/theme/systemTemplates/preview";
import type { SystemTemplateSummary } from "@/lib/theme/systemTemplates/types";
import { disabledImageCandidateId } from "@/lib/theme/project/state";
import { getThemeSlots, getThemeTemplate } from "@/lib/theme/templates";

function visual(overrides: Partial<TemplatePreviewVisual> = {}): TemplatePreviewVisual {
  return {
    platform: "android",
    chatBackgroundColor: "#ffffff",
    mainBackgroundColor: "#ffffff",
    tabBackgroundColor: "#ffffff",
    myBubbleTextColor: "#000000",
    friendBubbleTextColor: "#000000",
    myBubbleFillColor: "#facc15",
    friendBubbleFillColor: "#ffffff",
    mainHeaderColor: "#ffffff",
    mainHeaderForegroundColor: "#000000",
    bodyCellColor: "#ffffff",
    titleColor: "#000000",
    paragraphColor: "#000000",
    descriptionColor: "#000000",
    sectionTitleColor: "#000000",
    bodyCellBorderColor: "#eeeeee",
    unreadColor: "#ff0000",
    chatInput: { inputBackground: "#ffffff", inputTextColor: "#000000", menuIconColor: "#000000", menuButtonColor: "#ffffff", sendButtonColor: "#ffffff", sendIconColor: "#000000" },
    ...overrides,
  };
}

describe("getCorePreviewImageUrls", () => {
  it("배경 두 장과 말풍선 두 장을 기다린다", () => {
    const urls = getCorePreviewImageUrls(
      visual({
        mainBackgroundImage: "main.png",
        chatBackgroundImage: "chat.png",
        myBubbleImage: "me.png",
        friendBubbleImage: "you.png",
      }),
    );

    expect(urls).toEqual(["main.png", "chat.png", "me.png", "you.png"]);
  });

  // 탭 아이콘·프로필은 비어도 티가 작아 모달을 붙잡아 둘 이유가 없다.
  it("탭 아이콘과 프로필은 기다리지 않는다", () => {
    const urls = getCorePreviewImageUrls(
      visual({
        chatBackgroundImage: "chat.png",
        profileImage: "profile.png",
        profileImageFull: "profile-full.png",
        tabIcons: { friends: "friends.png", chatsFocused: "chats.png" },
      }),
    );

    expect(urls).toEqual(["chat.png"]);
  });

  it("색상만 쓰는 템플릿은 기다릴 이미지가 없다", () => {
    expect(getCorePreviewImageUrls(visual())).toEqual([]);
  });

  // 같은 이미지를 두 슬롯이 함께 쓰면 한 번만 받는다.
  it("같은 URL은 한 번만 돌려준다", () => {
    const urls = getCorePreviewImageUrls(visual({ myBubbleImage: "bubble.png", friendBubbleImage: "bubble.png" }));
    expect(urls).toEqual(["bubble.png"]);
  });
});

describe("resolvePreviewUploadPath", () => {
  // 카드 썸네일을 굽는 supabaseRepository도 이 함수를 쓴다. 예전에는 같은 로직이 그쪽에
  // 복제돼 있었고 한쪽만 고쳐 썸네일에만 버그가 남았다. 계약을 여기서 직접 고정한다.
  const slots = getThemeSlots("android");
  const mainBackground = slots.find((slot) => slot.role === "main_background")!;
  const entry = { id: "orphan", fileName: "other.png", mimeType: "image/png", size: 1, storagePath: "system-templates/other/bg.png" };

  it("이미지 사용 안 함이면 bucket에 남은 항목을 무시한다", () => {
    const path = resolvePreviewUploadPath(mainBackground, { [mainBackground.id]: [entry] }, { [mainBackground.id]: disabledImageCandidateId });
    expect(path).toBeUndefined();
  });

  it("선택이 아예 없으면 첫 항목으로 떨어진다", () => {
    const path = resolvePreviewUploadPath(mainBackground, { [mainBackground.id]: [entry] }, {});
    expect(path).toBe("system-templates/other/bg.png");
  });

  it("선택된 항목이 있으면 그 항목을 쓴다", () => {
    const selected = { id: "picked", fileName: "picked.png", mimeType: "image/png", size: 1, storagePath: "system-templates/self/picked.png" };
    const path = resolvePreviewUploadPath(mainBackground, { [mainBackground.id]: [entry, selected] }, { [mainBackground.id]: "picked" });
    expect(path).toBe("system-templates/self/picked.png");
  });
});

describe("createSystemTemplatePreviewVisual", () => {
  it("peer 슬롯이 소유한 공유 업로드 ref를 말풍선 미리보기에 사용한다", () => {
    const template = getThemeTemplate("basic");
    const slots = getThemeSlots("android");
    const me1 = slots.find((slot) => slot.role === "bubble_me_1")!;
    const me2 = slots.find((slot) => slot.role === "bubble_me_2")!;
    const storagePath = "system-templates/shared-bubble.png";
    const summary: SystemTemplateSummary = {
      id: "template-id",
      title: "공유 말풍선",
      baseTemplateId: "basic",
      platform: "android",
      status: "published",
      visibility: "public",
      pricingType: "free",
      tags: [],
      createdAt: 1,
      updatedAt: 1,
      uploadCount: 1,
      colorCount: 0,
      colors: {},
      candidateSelections: { [me1.id]: "shared-upload" },
      uploadRefs: {
        [me2.id]: [{ id: "shared-upload", fileName: "bubble.png", mimeType: "image/png", size: 1, storagePath }],
      },
      previewMetadata: {},
    };

    const result = createSystemTemplatePreviewVisual({
      template,
      platform: "android",
      summary,
      signedUrls: { [storagePath]: "https://example.com/shared-bubble.png" },
    });

    expect(result.myBubbleImage).toBe("https://example.com/shared-bubble.png");
  });

  it("이미지 사용 안 함으로 둔 슬롯은 bucket에 남은 고아 업로드를 쓰지 않는다", () => {
    // 회귀 가드: "사용 안 함"도 선택이 없을 때와 같은 undefined로 해석돼 첫 항목 폴백을 탔고,
    // 운영자가 해제해 둔 다른 템플릿 배경이 카드 썸네일에 구워졌다. 편집기는 같은 슬롯을
    // 비워 그리므로 발행물만 조용히 어긋난다.
    const template = getThemeTemplate("basic");
    const slots = getThemeSlots("android");
    const mainBackground = slots.find((slot) => slot.role === "main_background")!;
    const orphanPath = "system-templates/other-template/main-background.png";
    const summary: SystemTemplateSummary = {
      id: "template-id",
      title: "배경 없는 템플릿",
      baseTemplateId: "basic",
      platform: "android",
      status: "published",
      visibility: "public",
      pricingType: "free",
      tags: [],
      createdAt: 1,
      updatedAt: 1,
      uploadCount: 1,
      colorCount: 0,
      colors: {},
      candidateSelections: { [mainBackground.id]: disabledImageCandidateId },
      uploadRefs: {
        [mainBackground.id]: [{ id: "orphan", fileName: "other.png", mimeType: "image/png", size: 1, storagePath: orphanPath }],
      },
      previewMetadata: {},
    };

    const result = createSystemTemplatePreviewVisual({
      template,
      platform: "android",
      summary,
      signedUrls: { [orphanPath]: "https://example.com/other-template.png" },
    });

    expect(result.mainBackgroundImage).toBeUndefined();
  });

  it("선택이 아예 없으면 기존대로 첫 업로드로 떨어진다", () => {
    const template = getThemeTemplate("basic");
    const slots = getThemeSlots("android");
    const mainBackground = slots.find((slot) => slot.role === "main_background")!;
    const storagePath = "system-templates/template-id/main-background.png";
    const summary: SystemTemplateSummary = {
      id: "template-id",
      title: "선택 없는 템플릿",
      baseTemplateId: "basic",
      platform: "android",
      status: "published",
      visibility: "public",
      pricingType: "free",
      tags: [],
      createdAt: 1,
      updatedAt: 1,
      uploadCount: 1,
      colorCount: 0,
      colors: {},
      candidateSelections: {},
      uploadRefs: {
        [mainBackground.id]: [{ id: "only", fileName: "bg.png", mimeType: "image/png", size: 1, storagePath }],
      },
      previewMetadata: {},
    };

    const result = createSystemTemplatePreviewVisual({
      template,
      platform: "android",
      summary,
      signedUrls: { [storagePath]: "https://example.com/main-background.png" },
    });

    expect(result.mainBackgroundImage).toBe("https://example.com/main-background.png");
  });

  it("기존 iOS preview metadata의 8자리 색상도 export와 같은 6자리 색상으로 정규화한다", () => {
    const template = getThemeTemplate("basic");
    const summary: SystemTemplateSummary = {
      id: "legacy-ios-template",
      title: "이전 iOS 템플릿",
      baseTemplateId: "basic",
      platform: "ios",
      status: "published",
      visibility: "public",
      pricingType: "free",
      tags: [],
      createdAt: 1,
      updatedAt: 1,
      uploadCount: 0,
      colorCount: 1,
      colors: {},
      candidateSelections: {},
      uploadRefs: {},
      previewMetadata: { colors: { mainBackground: "#80112233" } },
    };

    const result = createSystemTemplatePreviewVisual({ template, platform: "ios", summary, signedUrls: {} });

    expect(result.mainBackgroundColor).toBe("#112233");
  });

  it("bubble_me_2/bubble_you_2(연속 메시지 변형)의 ref와 geometry도 함께 채운다", () => {
    const template = getThemeTemplate("basic");
    const summary: SystemTemplateSummary = {
      id: "template-id",
      title: "네 슬롯 말풍선",
      baseTemplateId: "basic",
      platform: "android",
      status: "published",
      visibility: "public",
      pricingType: "free",
      tags: [],
      createdAt: 1,
      updatedAt: 1,
      uploadCount: 0,
      colorCount: 0,
      colors: {},
      candidateSelections: {},
      uploadRefs: {},
      previewMetadata: {
        refs: { myBubble2: "path/me2.png", friendBubble2: "path/you2.png" },
        bubbles: {
          myBubble2: { flipX: true },
          friendBubble2: { flipX: false },
        },
      },
    };

    const result = createSystemTemplatePreviewVisual({
      template,
      platform: "android",
      summary,
      signedUrls: { "path/me2.png": "https://example.com/me2.png", "path/you2.png": "https://example.com/you2.png" },
    });

    expect(result.myBubbleImage2).toBe("https://example.com/me2.png");
    expect(result.friendBubbleImage2).toBe("https://example.com/you2.png");
    expect(result.myBubbleFlipX2).toBe(true);
    expect(result.friendBubbleFlipX2).toBe(false);
  });
});
