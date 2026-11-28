/**
 * 내보내기 요청 용량의 계산과 안내 문구.
 *
 * 서버(`readAndroidBundleUpload`)와 클라이언트 사전 검사가 **같은 규칙**을 써야 한다. 규칙을 두 곳에
 * 따로 쓰면 어긋나서 "브라우저는 통과시키고 서버는 거절하는" 상황이 생긴다.
 *
 * 규칙: 매니페스트의 경로 하나하나가 그 파일 크기만큼 합계에 들어간다. 같은 이미지가 여러 경로에
 * 쓰이면(예: `drawable-xxhdpi`와 `drawable-sw600dp`) 경로 수만큼 중복해서 센다. 업로드되는 바이트는
 * 한 번이지만, 빌더가 경로마다 파일을 따로 쓰기 때문이다(`lib/theme/android/requestShared.ts`).
 *
 * DOM API와 `@/` 별칭을 쓰지 않는다. 서버·브라우저·테스트가 모두 이 모듈을 가져온다.
 */
export type ExportPayloadEntry = { path: string; bytes: number };

export type ExportPayloadUsage = {
  totalBytes: number;
  /**
   * 경로별 크기. 큰 순서이고 같은 크기는 경로 이름순이다.
   *
   * **자르지 않는다.** 서버는 경로가 어느 슬롯인지 모르고, 슬롯 단위로 합치는 것은 클라이언트다. 합치기 전에
   * 일부만 남기면 슬롯의 작은 경로가 빠져 비율과 순위가 틀어진다. 실제 Android 매니페스트는 이미지 슬롯 45개·
   * 출력 경로 82개라 고정 개수로 자르면 모자란다. 매니페스트가 최대 300개 파일로 제한되므로(`maxAndroidExportFiles`)
   * 응답은 수십 KB를 넘지 않는다.
   */
  entries: ExportPayloadEntry[];
};

/** 서버가 413 응답에 싣고 클라이언트가 읽는 계약. */
export type ExportPayloadDetails = ExportPayloadUsage & { maxBytes: number };

/** 상세를 알 수 없을 때(예: `content-length` 초과) 쓰는 일반 안내. 서버 응답과 클라이언트가 같은 문구를 쓴다. */
export const exportPayloadTooLargeMessage = "이미지 용량이 너무 커서 내보낼 수 없어요.\n이미지 크기를 줄이거나 올린 이미지 수를 줄인 뒤 다시 시도해 주세요.";

export function measureExportPayload(entries: Iterable<ExportPayloadEntry>): ExportPayloadUsage {
  const sorted = [...entries].sort((left, right) => right.bytes - left.bytes || left.path.localeCompare(right.path));
  let totalBytes = 0;
  for (const entry of sorted) totalBytes += entry.bytes;
  return { totalBytes, entries: sorted };
}

export function isExportPayloadDetails(value: unknown): value is ExportPayloadDetails {
  if (typeof value !== "object" || value === null) return false;
  const details = value as Record<string, unknown>;
  return (
    isNonNegativeNumber(details.totalBytes) &&
    isNonNegativeNumber(details.maxBytes) &&
    Array.isArray(details.entries) &&
    details.entries.every(
      (entry) => typeof entry === "object" && entry !== null && typeof (entry as ExportPayloadEntry).path === "string" && isNonNegativeNumber((entry as ExportPayloadEntry).bytes),
    )
  );
}

function isNonNegativeNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

/** 안내에 올리는 이미지 수. 줄일 대상을 고르기에 상위 몇 개면 충분하다. */
const shownLargestCount = 3;

/**
 * 사용자에게 보여 줄 문구.
 *
 * **사용자가 아는 것만 쓴다.** 경로 수, 서버가 센 용량(MB), 한도 숫자는 보여 주지 않는다. 사용자가 올린
 * 파일 크기와 서버가 센 합계는 단위가 달라서(같은 이미지를 해상도별로 여러 번 센다) 숫자를 보여 주면
 * "1MB짜리를 올렸는데 13MB라니"처럼 이해할 수 없게 된다. 대신 **단위와 무관한 비율**만 쓴다.
 *
 * - 어느 이미지가 용량을 많이 차지하는지: 슬롯 이름 + 전체에서 차지하는 비율
 * - 얼마나 줄이면 되는지: 한도를 넘은 만큼의 비율
 *
 * `labelForPath`가 경로를 사용자가 편집기에서 보는 슬롯 이름으로 바꾼다. 이름을 알 수 없으면 파일 이름을 쓴다.
 * 줄바꿈(`\n`)이 들어가므로 알림은 `whitespace-pre-line`으로 그려야 한다.
 */
export function formatExportPayloadMessage(details: ExportPayloadDetails, labelForPath: (path: string) => string | undefined) {
  // 비율의 분모가 없으면 숫자를 지어내지 않고 일반 안내만 준다.
  if (!(details.totalBytes > 0)) return exportPayloadTooLargeMessage;

  const bytesByLabel = new Map<string, number>();
  for (const entry of details.entries) {
    const label = labelForPath(entry.path) ?? entry.path.split("/").at(-1) ?? entry.path;
    bytesByLabel.set(label, (bytesByLabel.get(label) ?? 0) + entry.bytes);
  }

  const largestLines = [...bytesByLabel.entries()]
    .sort((left, right) => right[1] - left[1])
    .slice(0, shownLargestCount)
    .map(([label, bytes]) => `• ${label} · 전체의 ${Math.max(1, Math.round((bytes / details.totalBytes) * 100))}%`);

  // 한도를 넘은 만큼. 소수는 올려서 "이만큼 줄이면 된다"가 모자라지 않게 한다.
  const reducePercent = Math.min(99, Math.max(1, Math.ceil((1 - details.maxBytes / details.totalBytes) * 100)));

  return [
    "이미지 용량이 너무 커서 내보낼 수 없어요.",
    largestLines.length > 0 ? ["용량을 많이 차지하는 이미지", ...largestLines].join("\n") : null,
    `이미지 크기를 줄이거나 올린 이미지 수를 줄여 전체 용량을 약 ${reducePercent}% 줄인 뒤 다시 시도해 주세요.`,
  ]
    .filter((line): line is string => line !== null)
    .join("\n");
}

/**
 * 용량 초과를 알리는 오류. 업로드 전 사전 검사와 서버의 413 응답이 모두 이 오류가 된다.
 *
 * 알림 표시 방식(남겨 두기, 대화상자 닫기)이 이 클래스로 결정되므로, **용량 초과로 판정한 모든 경로**가
 * 같은 오류를 만들어야 한다. `details`는 있으면 슬롯 이름과 비율이 들어간 문구를 만들 수 있다는 뜻이고,
 * 없어도(예: `content-length` 413) 일반 안내로 같은 방식으로 표시된다.
 */
export class ExportPayloadTooLargeError extends Error {
  constructor(
    message: string,
    public readonly details?: ExportPayloadDetails,
  ) {
    super(message);
    this.name = "ExportPayloadTooLargeError";
  }
}
