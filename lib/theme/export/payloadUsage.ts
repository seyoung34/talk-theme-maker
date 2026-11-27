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
  /** 크기 내림차순. 같은 크기는 경로 이름순. */
  largest: ExportPayloadEntry[];
};

/** 서버가 413 응답에 싣고 클라이언트가 읽는 계약. */
export type ExportPayloadDetails = ExportPayloadUsage & { maxBytes: number };

/**
 * 응답에 싣는 항목 수. 문구는 슬롯 단위로 합쳐 상위 3개만 보여 주지만, 서버는 경로가 어느 슬롯인지
 * 모른다. 경로 8개만 싣고 클라이언트가 합치면 슬롯의 작은 경로(예: 스플래시 `xhdpi`)가 빠져 합계가 실제보다
 * 작게 나온다. 파일을 올리는 경로는 보통 40개 안팎이라 64개면 사실상 전부 담기고, 응답은 수 KB다.
 */
export const exportPayloadLargestCount = 64;

export function measureExportPayload(entries: Iterable<ExportPayloadEntry>): ExportPayloadUsage {
  const all = [...entries];
  let totalBytes = 0;
  for (const entry of all) totalBytes += entry.bytes;
  const largest = all
    .slice()
    .sort((left, right) => right.bytes - left.bytes || left.path.localeCompare(right.path))
    .slice(0, exportPayloadLargestCount);
  return { totalBytes, largest };
}

export function isExportPayloadDetails(value: unknown): value is ExportPayloadDetails {
  if (typeof value !== "object" || value === null) return false;
  const details = value as Record<string, unknown>;
  return (
    isNonNegativeNumber(details.totalBytes) &&
    isNonNegativeNumber(details.maxBytes) &&
    Array.isArray(details.largest) &&
    details.largest.every(
      (entry) => typeof entry === "object" && entry !== null && typeof (entry as ExportPayloadEntry).path === "string" && isNonNegativeNumber((entry as ExportPayloadEntry).bytes),
    )
  );
}

function isNonNegativeNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

export function formatMegabytes(bytes: number) {
  return `${(bytes / (1024 * 1024)).toFixed(1)}MB`;
}

/**
 * 사용자에게 보여 줄 문구.
 *
 * `labelForPath`가 경로를 슬롯 이름으로 바꾼다. 같은 슬롯의 여러 경로는 합쳐서 보여 준다. 사용자가
 * 줄일 수 있는 단위는 경로가 아니라 "어느 이미지"이기 때문이다. 이름을 알 수 없으면 파일 이름을 쓴다.
 */
export function formatExportPayloadMessage(details: ExportPayloadDetails, labelForPath: (path: string) => string | undefined) {
  const byLabel = new Map<string, { bytes: number; paths: number }>();
  for (const entry of details.largest) {
    const label = labelForPath(entry.path) ?? entry.path.split("/").at(-1) ?? entry.path;
    const current = byLabel.get(label) ?? { bytes: 0, paths: 0 };
    byLabel.set(label, { bytes: current.bytes + entry.bytes, paths: current.paths + 1 });
  }
  const largest = [...byLabel.entries()]
    .sort((left, right) => right[1].bytes - left[1].bytes)
    .slice(0, 3)
    .map(([label, value]) => `${label} ${formatMegabytes(value.bytes)}${value.paths > 1 ? `(${value.paths}개 경로)` : ""}`);

  return [
    `내보낼 파일의 크기 합계가 ${formatMegabytes(details.totalBytes)}로 한도 ${formatMegabytes(details.maxBytes)}를 넘었습니다.`,
    "같은 이미지가 여러 해상도 경로에 들어가면 각각 계산됩니다.",
    largest.length > 0 ? `큰 항목: ${largest.join(", ")}.` : null,
    "이미지 크기를 줄이거나 직접 올린 이미지 수를 줄인 뒤 다시 시도해 주세요.",
  ]
    .filter((line): line is string => line !== null)
    .join(" ");
}

/** 클라이언트 사전 검사가 던진다. 업로드 전에 한도 초과를 알린다. */
export class ExportPayloadTooLargeError extends Error {
  constructor(
    public readonly details: ExportPayloadDetails,
    message: string,
  ) {
    super(message);
    this.name = "ExportPayloadTooLargeError";
  }
}
