"use client";

import { useCallback, useState } from "react";

/** 새로고침 전까지만 기억한다. 끈 채로 잊지 않도록 저장소에는 남기지 않는다. */
let sessionVisible = true;

/** 프리뷰의 활성 슬롯 외곽선 표시 여부. 홍보 영상을 찍을 때 잠시 끄는 용도라 기본은 켜짐이다. */
export function usePreviewSelectionOutline() {
  const [visible, setVisible] = useState(sessionVisible);
  const change = useCallback((next: boolean) => {
    sessionVisible = next;
    setVisible(next);
  }, []);
  return [visible, change] as const;
}
