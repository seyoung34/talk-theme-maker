import type { SystemTemplateRoleMerge } from "@/lib/theme/project/draft";
import type { ThemePlatform } from "@/lib/theme/types";

type Merge = Pick<SystemTemplateRoleMerge, "conflicts" | "needsResize">;
const platformLabel: Record<ThemePlatform, string> = { android: "Android", ios: "iOS" };
/** 한 role이 이미지·말풍선 값으로 두 번 기록될 수 있어 항목 수는 role로 센다. */
const countRoles = (entries: readonly { role: string }[] | undefined) => new Set(entries?.map((entry) => entry.role)).size;

/** 관리자가 양쪽 variant를 함께 열었을 때의 안내. 고칠 수 있는 사람에게만 보인다. */
export function adminTemplateMergeMessage(merge?: Merge): string | null {
  const different = countRoles(merge?.conflicts);
  const resize = countRoles(merge?.needsResize);
  if (!different && !resize) return null;
  return [
    different ? `Android와 iOS 값이 서로 다른 항목 ${different}개: 지금 플랫폼 기준으로 열었어요.` : "",
    resize ? `크기 조정이 필요한 이미지 ${resize}건을 확인해 주세요.` : "",
  ].filter(Boolean).join(" ");
}

/** 사용자가 `next`로 전환했을 때, 그 플랫폼에 따로 있던 이미지 대신 편집하던 이미지를 이어 쓰는 항목의 안내. */
export function platformSwitchMergeMessage(merge: Merge | undefined, next: ThemePlatform): string | null {
  const carried = countRoles(merge?.conflicts?.filter((entry) => entry.otherPlatform === next && (entry.bucket === "remoteUploadRefs" || entry.bucket === "uploads")));
  return carried ? `${platformLabel[next]}용 이미지가 따로 있는 항목 ${carried}개는 편집하던 이미지를 이어서 써요.` : null;
}
