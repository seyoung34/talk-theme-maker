export type AiPromptTemplate = {
  styleTemplateId?: string;
  id: string;
  title: string;
  thumbnail: string;
  promptKo: string;
  subjectHighlight: string;
};

export const aiPromptTemplates: readonly AiPromptTemplate[] = [
  { id: "handdrawn", styleTemplateId: "wobbly-handdrawn", title: "삐뚤빼뚤 손그림", thumbnail: "/images/ai-templates/handdrawn.webp", promptKo: "삐뚤빼뚤한 손그림 일러스트 느낌의 강아지 테마, 따뜻한 크림색 바탕과 부드러운 연필 선", subjectHighlight: "강아지" },
  { id: "pixel", styleTemplateId: "pixel-art", title: "픽셀 아트", thumbnail: "/images/ai-templates/pixel.webp", promptKo: "레트로 픽셀 아트 도트 느낌의 고양이 테마, 깔끔한 파스텔 배경과 귀여운 도트 아이콘", subjectHighlight: "고양이" },
  { id: "glossy-3d", styleTemplateId: "glossy-3d", title: "탱글탱글 3D", thumbnail: "/images/ai-templates/glossy-3d.webp", promptKo: "탱글탱글한 3D 장난감 느낌의 고양이 테마, 밝은 파스텔 배경과 반짝이는 큰 눈", subjectHighlight: "고양이" },
  { id: "silly-doodle", styleTemplateId: "silly-doodle", title: "하찮은 낙서", thumbnail: "/images/ai-templates/silly-doodle.webp", promptKo: "하늘색 목도리를 한 크림색 아기 고양이, 마우스로 대충 그린 하찮은 낙서 느낌", subjectHighlight: "고양이" },
];
/** Cards still private in the database. The fallback shows on first paint to everyone, so list a card here until an admin has published it. */
const unpublishedIds: readonly string[] = ["silly-doodle"];
export const DEFAULT_AI_PROMPT_TEMPLATES = aiPromptTemplates.filter((card) => !unpublishedIds.includes(card.id));
