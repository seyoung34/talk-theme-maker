"use client";

import { useCallback, useRef } from "react";

/**
 * 렌더마다 새로 만든 함수의 최신 클로저를 부르는, 참조가 바뀌지 않는 함수.
 *
 * 알림 버튼처럼 한참 뒤에 불리는 콜백이 오래된 렌더의 값을 잡지 않게 한다.
 * ref는 렌더 중에 갱신한다 — 이 편집기의 다른 "최신 핸들러 ref"와 같은 방식이다.
 */
export function useLatestCallback<Args extends unknown[], Result>(callback: (...args: Args) => Result): (...args: Args) => Result {
  const ref = useRef(callback);
  ref.current = callback;
  return useCallback((...args: Args) => ref.current(...args), []);
}
