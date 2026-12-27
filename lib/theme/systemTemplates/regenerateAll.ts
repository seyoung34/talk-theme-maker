export type RegenerateTarget = { id: string; title: string };

export type RegenerateFailure = { target: RegenerateTarget; reason: string };

export type RegenerateAllResult = {
  total: number;
  done: number;
  failures: RegenerateFailure[];
};

/** 지금 처리 중인 대상. `current`는 1부터 센다. */
export type RegenerateProgress = { current: number; total: number; title: string };

/**
 * 시스템 템플릿 프리뷰 일괄 재생성.
 *
 * 순차 처리한다. 병렬로 돌리면 서명·업로드 요청이 한꺼번에 몰려 Storage 한도를 더 쉽게 넘긴다.
 * 생성과 업로드는 브라우저가 Supabase에 직접 하므로 Worker CPU를 쓰지 않는다.
 *
 * 하나가 실패해도 끝까지 진행하고, 실패한 대상과 사유를 모아 돌려준다. 호출부는 그 대상만
 * 다시 넘겨 재시도한다.
 */
export async function regenerateSystemTemplatePreviews(
  targets: RegenerateTarget[],
  regenerate: (id: string) => Promise<void>,
  onProgress?: (progress: RegenerateProgress) => void,
): Promise<RegenerateAllResult> {
  const failures: RegenerateFailure[] = [];
  for (const [index, target] of targets.entries()) {
    onProgress?.({ current: index + 1, total: targets.length, title: target.title });
    try {
      await regenerate(target.id);
    } catch (error) {
      console.error("프리뷰 재생성 실패", target.id, error);
      failures.push({ target, reason: toReason(error) });
    }
  }
  return { total: targets.length, done: targets.length - failures.length, failures };
}

/** Supabase 오류는 `Error`가 아닌 `{ message }` 객체로도 온다. */
function toReason(error: unknown) {
  const message = typeof error === "object" && error !== null && "message" in error ? String(error.message) : typeof error === "string" ? error : "";
  return message.trim() || "원인을 알 수 없는 오류";
}
