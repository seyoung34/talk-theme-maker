import type { EngineStyleTemplateId } from "./engineResult/styleTemplates";

export type AiPromptTemplate = {
  styleTemplateId?: EngineStyleTemplateId;
  id: string;
  title: string;
  thumbnail: string;
  promptKo: string;
  subjectHighlight: string;
};

export const aiPromptTemplates: readonly AiPromptTemplate[] = [
  { id: "handdrawn", styleTemplateId: "wobbly-handdrawn", title: "삐뚤빼뚤 손그림", thumbnail: "/images/ai-templates/handdrawn.webp", promptKo: "삐뚤빼뚤한 손그림 일러스트 느낌의 강아지 테마, 따뜻한 크림색 바탕과 부드러운 연필 선", subjectHighlight: "강아지" },
  { id: "paper", styleTemplateId: "soft-paper-cut", title: "포근한 색종이", thumbnail: "/images/ai-templates/paper.webp", promptKo: "포근한 색종이를 오려 붙인 콜라주 느낌의 고양이 테마, 부드러운 파스텔 톤과 둥근 모양", subjectHighlight: "고양이" },
  { id: "pixel", styleTemplateId: "pixel-art", title: "픽셀 아트", thumbnail: "/images/ai-templates/pixel.webp", promptKo: "레트로 픽셀 아트 도트 느낌의 강아지 테마, 깔끔한 파스텔 배경과 귀여운 도트 아이콘", subjectHighlight: "강아지" },
];
export const DEFAULT_AI_PROMPT_TEMPLATES = aiPromptTemplates;
