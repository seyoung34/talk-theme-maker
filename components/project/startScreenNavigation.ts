import type { EditorNavigationRestore } from "@/components/project/hooks/useEditorNavigation";
import { getSectionGroups } from "@/components/project/projectModel";
import { getAuthoringSlots } from "@/lib/theme/project/authoringPolicy";
import type { PreviewScreenId } from "@/lib/theme/systemTemplates/previewScreenData";
import { getThemeSlots } from "@/lib/theme/templates";
import type { ThemePlatform, ThemeSection } from "@/lib/theme/types";

/** 갤러리 모달의 화면 → 편집기 섹션. 프로필은 전용 섹션이 없어 친구 화면으로 연다. */
const sectionByScreen = { friends: "main", chats: "tabs", chatroom: "chatroom", profile: "main" } as const satisfies Record<PreviewScreenId, ThemeSection>;

/** 새 시작의 첫 탐색 상태. 갤러리에서 보던 화면을 모르면(만료·새로고침 등) 친구 화면이다. */
export function navigationForStartScreen(screenId: PreviewScreenId | undefined, platform: ThemePlatform): EditorNavigationRestore {
  const activeSection = screenId ? sectionByScreen[screenId] : "main";
  // 섹션을 눌러 들어온 것과 같은 첫 그룹을 고른다. 슬롯은 비워 두면 그 그룹의 첫 슬롯이 된다.
  const activeGroup = getSectionGroups(activeSection, getAuthoringSlots(getThemeSlots(platform), platform))[0] ?? "background";
  return { activeSection, activeGroup, selectedSlotId: undefined };
}
