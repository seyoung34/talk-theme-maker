"use client";

import { createContext, useContext } from "react";
import { useUploadPreviewUrls } from "@/components/project/hooks/useUploadPreviewUrls";
import type { SlotUploads } from "@/components/project/projectModel";

const SharedUploadPreviewUrlsContext = createContext<Record<string, string> | null>(null);
const noUploads: SlotUploads = {};

/**
 * 편집기 루트가 `useUploadPreviewUrls(uploads)`를 한 번만 호출해 내려 준다.
 *
 * 그룹 레일·편집 패널·배경 짝 패널이 각자 호출하면 같은 업로드에 blob URL이 패널 수만큼 만들어지고
 * 해제됐다. 공급자 밖(단독 렌더, 테스트)에서는 예전처럼 자기 URL을 만든다.
 */
export const UploadPreviewUrlsProvider = SharedUploadPreviewUrlsContext.Provider;

export function useSharedUploadPreviewUrls(uploads: SlotUploads): Record<string, string> {
  const shared = useContext(SharedUploadPreviewUrlsContext);
  // 공급자가 있으면 빈 입력을 넘겨 로컬 blob URL을 만들지 않는다. 훅 호출 순서는 그대로 유지한다.
  const local = useUploadPreviewUrls(shared ? noUploads : uploads);
  return shared ?? local;
}
