import type { SystemTemplateRoleMerge } from "@/lib/theme/project/draft";

export function systemTemplateMergeMessage(merge?: Pick<SystemTemplateRoleMerge, "conflicts" | "needsResize">): string | null {
  const conflicts = merge?.conflicts?.length ?? 0;
  const resize = merge?.needsResize?.length ?? 0;
  if (!conflicts && !resize) return null;
  return [conflicts ? `이미지 충돌 ${conflicts}건: 현재 플랫폼 기준으로 적용했어요.` : "", resize ? `크기 조정이 필요한 이미지 ${resize}건을 확인해 주세요.` : ""].filter(Boolean).join(" ");
}
