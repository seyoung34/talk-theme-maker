import { buildAndroidThemeExportFiles, getAndroidSlotExportPaths, type AndroidExportFile } from "@/lib/theme/android/export";
import { ExportPayloadTooLargeError, exportPayloadTooLargeMessage, formatExportPayloadMessage, isExportPayloadDetails, measureExportPayload } from "@/lib/theme/export/payloadUsage";
import { maxExportRequestBytes } from "@/lib/theme/exportRequest";
import type { ThemeAssetSlot } from "@/lib/theme/templates";
import { buildIosThemeExportFiles } from "@/lib/theme/ios/export";
import { toExportFailureReason, type ExportFailureReason } from "@/lib/theme/export/failureReason";
import type { AndroidExportPayloadOptions, ExportMode, ExportPayloadOptions, IosExportPayloadOptions } from "@/components/project/exportModel";
import { parseCatalogAssetSelection, type CatalogAssetSelection } from "@/lib/theme/assetCatalog/registry";
import type { CatalogTransform } from "@/lib/theme/export/catalogTransform";
import type { ThemeResourceRole } from "@/lib/theme/types";
import { normalizeTemplateAttribution } from "@/lib/theme/export/templateAttribution";
import { normalizeSourceSystemTemplateBundleId } from "@/lib/theme/templateOrigin";

export async function createExportFormData(options: ExportPayloadOptions) {
  const form = isIosExportMode(options.mode)
    ? await createIosExportFormData({ ...options, mode: options.mode })
    : await createAndroidExportFormData({ ...options, mode: isAndroidExportMode(options.mode) ? options.mode : "apk" });
  const attribution = normalizeTemplateAttribution(options.systemTemplateBundleId, options.systemTemplateVariantId);
  if (attribution.systemTemplateBundleId) form.set("systemTemplateBundleId", attribution.systemTemplateBundleId);
  if (attribution.systemTemplateVariantId) form.set("systemTemplateVariantId", attribution.systemTemplateVariantId);
  // 직접 사용 출처가 있으면 파생 출처는 보내지 않는다. 서버도 둘을 함께 기록하지 않는다.
  const sourceBundleId = attribution.systemTemplateBundleId ? null : normalizeSourceSystemTemplateBundleId(options.sourceSystemTemplateBundleId);
  if (sourceBundleId) form.set("sourceSystemTemplateBundleId", sourceBundleId);
  return form;
}

/** 출력 경로를 슬롯 이름으로 바꾼다. 안내 문구에서 사용자가 줄일 이미지를 가리키는 데 쓴다. */
export function createExportPathLabeler(slots: readonly ThemeAssetSlot[]) {
  const labels = new Map<string, string>();
  for (const slot of slots) {
    if (slot.platform !== "android") continue;
    for (const path of getAndroidSlotExportPaths(slot)) labels.set(path, slot.label);
  }
  return (path: string) => labels.get(path);
}

/**
 * 업로드 전에 서버와 같은 규칙으로 크기를 확인한다.
 *
 * 서버는 경로마다 파일 크기를 더하므로, 같은 이미지를 여러 경로가 공유하면 실제 업로드보다 크게 센다.
 * 그 합계를 그대로 계산해야 "브라우저는 통과, 서버는 거절"이 생기지 않는다. `serverAsset`·`catalogAsset`은
 * 바이트가 브라우저에 없어 세지 못하므로 이 검사는 서버 판단의 **하한**이다.
 */
export function assertAndroidExportPayloadWithinLimit(exportFiles: readonly AndroidExportFile[], slots: readonly ThemeAssetSlot[]) {
  const usage = measureExportPayload(exportFiles.flatMap((file) => ("blob" in file ? [{ path: file.path, bytes: file.blob.size }] : [])));
  if (usage.totalBytes <= maxExportRequestBytes) return;
  const details = { ...usage, maxBytes: maxExportRequestBytes };
  throw new ExportPayloadTooLargeError(formatExportPayloadMessage(details, createExportPathLabeler(slots)), details);
}

/** 서버가 용량 초과로 판정했음을 알리는 `reason`. `content-length` 413은 `payload_too_large`, 합산 초과는 `export_payload_too_large`. */
const payloadTooLargeReasons = new Set(["payload_too_large", "export_payload_too_large"]);

/**
 * 서버의 용량 초과 응답을 `ExportPayloadTooLargeError`로 만든다. 용량 초과가 아니면 `undefined`.
 *
 * 알림 표시 방식(남겨 두기, 대화상자 닫기)이 이 오류로 정해지므로 **상세 유무와 무관하게** 용량 초과로 판정한 응답은
 * 모두 이 오류가 되어야 한다. 상세가 있으면 사전 검사와 같은 문구(슬롯 이름·비율)를 만들고, 없거나 형식이 다르면
 * (예: `content-length` 413, 프록시가 만든 413) 서버 문구로, 그것도 없으면 일반 안내로 간다.
 */
export function readPayloadTooLargeError(
  response: { status: number },
  body: { error?: string; reason?: string; details?: unknown } | null | undefined,
  slots: readonly ThemeAssetSlot[],
) {
  const details = body?.details;
  if (isExportPayloadDetails(details)) {
    return new ExportPayloadTooLargeError(formatExportPayloadMessage(details, createExportPathLabeler(slots)), details);
  }
  if (response.status === 413 || (body?.reason !== undefined && payloadTooLargeReasons.has(body.reason))) {
    return new ExportPayloadTooLargeError(body?.error || exportPayloadTooLargeMessage);
  }
  return undefined;
}

export function isAndroidExportMode(mode: ExportMode): mode is "project" | "apk" | "apk-zip" {
  return mode === "project" || mode === "apk" || mode === "apk-zip";
}

export function isIosExportMode(mode: ExportMode): mode is "theme-zip" | "ktheme" {
  return mode === "theme-zip" || mode === "ktheme";
}

export function getExportProgressSteps(mode: ExportMode) {
  if (mode === "ktheme") {
    return ["CSS 생성", "이미지 정리", ".ktheme 패키징", "다운로드 준비"];
  }
  if (mode === "theme-zip") {
    return ["CSS 생성", "이미지 정리", "ZIP 패키징", "다운로드 준비"];
  }
  if (mode === "project") {
    return ["리소스 준비", "프로젝트 생성", "메타데이터 반영", "압축 정리", "다운로드 준비"];
  }
  if (mode === "apk-zip") {
    return ["리소스 준비", "프로젝트 생성", "APK 빌드", "ZIP 압축", "다운로드 준비"];
  }
  return ["리소스 준비", "프로젝트 생성", "APK 빌드", "결과물 정리", "다운로드 준비"];
}

export function getExportNotice(mode: ExportMode) {
  if (mode === "ktheme") return "iOS .ktheme 파일을 생성하는 중입니다.";
  if (mode === "theme-zip") return "iOS 테마 ZIP 파일을 생성하는 중입니다.";
  if (mode === "project") return "Android 프로젝트 ZIP을 생성하는 중입니다.";
  if (mode === "apk-zip") return "Android APK ZIP을 생성하는 중입니다.";
  return "Android APK를 빌드하는 중입니다.";
}

export function isLongRunningAndroidExportMode(mode: ExportMode) {
  return mode === "apk" || mode === "apk-zip";
}

export function getExportWaitNotice(mode: ExportMode) {
  if (isLongRunningAndroidExportMode(mode)) return "Android APK는 환경에 따라 약 1분 30초~2분이 걸리며, 작업 접수 후 백그라운드에서 생성됩니다.";
  if (mode === "ktheme" || mode === "theme-zip") return "iOS 파일은 작업 접수 후 백그라운드에서 생성됩니다.";
  return null;
}

// 클라이언트 측 상한. 서버 워치독이 최종 방어선이다.
const exportPollTimeoutMs = 12 * 60 * 1000;

export type AsyncExportOutcome =
  | { status: "completed"; downloadUrl: string; fileName: string }
  | { status: "cancelled" }
  | { status: "failed"; error: string; reason: ExportFailureReason; refunded?: boolean; freeQuotaRestored?: boolean };

// 비동기 export 큐잉 후 완료/실패까지 플랫폼별 status 엔드포인트를 폴링한다.
export async function pollAsyncExportStatus(
  platform: "android" | "ios",
  exportJobId: string,
  onStage?: (stage: string) => void,
  signal?: AbortSignal,
): Promise<AsyncExportOutcome> {
  const startedAt = Date.now();

  while (Date.now() - startedAt < exportPollTimeoutMs) {
    if (signal?.aborted) return { status: "cancelled" };
    let response: Response;
    try {
      response = await fetch(`/api/export/${platform}/status?jobId=${encodeURIComponent(exportJobId)}`, { cache: "no-store", signal });
    } catch (error) {
      if (signal?.aborted) return { status: "cancelled" };
      throw error;
    }
    const payload = (await response.json().catch(() => null)) as
      | { status: "pending"; stage: string }
      | { status: "completed"; downloadUrl: string; fileName: string }
      | { status: "failed"; error: string; reason?: string; refunded?: boolean; freeQuotaRestored?: boolean }
      | { error?: string }
      | null;

    if (response.ok && payload && "status" in payload) {
      if (payload.status === "pending") {
        onStage?.(payload.stage);
      } else if (payload.status === "completed") {
        return { status: "completed", downloadUrl: payload.downloadUrl, fileName: payload.fileName };
      } else {
        // 빌더가 만든 코드는 임의 문자열일 수 있으므로 허용 목록을 통과한 값만 분석에 쓴다.
        return { status: "failed", error: payload.error, reason: toExportFailureReason(payload.reason, platform === "ios" ? "ios_export_failed" : "android_build_failed"), refunded: payload.refunded, freeQuotaRestored: payload.freeQuotaRestored };
      }
    }

    await waitForExportPoll(getExportPollIntervalMs(Date.now() - startedAt), signal);
  }

  return { status: "failed", error: "내보내기 상태 확인 시간이 초과되었습니다. 잠시 후 다시 시도해 주세요.", reason: "poll_timeout" };
}

export type AsyncExportCancellationResult = {
  status: "cancelled" | "cancelling" | "completed" | "failed";
  cancelled: boolean;
  refunded?: boolean;
  freeQuotaRestored?: boolean;
  balance?: number;
  error?: string;
};

export async function cancelAsyncExport(platform: "android" | "ios", exportJobId: string): Promise<AsyncExportCancellationResult> {
  const response = await fetch(`/api/export/${platform}/cancel`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ exportJobId }),
  });
  const payload = await response.json().catch(() => null) as AsyncExportCancellationResult | { error?: string } | null;
  if (!response.ok && response.status !== 409) {
    throw new Error(payload && "error" in payload && payload.error ? payload.error : "내보내기 취소를 처리하지 못했습니다.");
  }
  if (!payload || !("status" in payload) || !("cancelled" in payload) || typeof payload.status !== "string" || typeof payload.cancelled !== "boolean") {
    throw new Error("내보내기 취소 응답이 올바르지 않습니다.");
  }
  return payload as AsyncExportCancellationResult;
}

function waitForExportPoll(delayMs: number, signal?: AbortSignal) {
  return new Promise<void>((resolve) => {
    let timer = 0;
    const onAbort = () => {
      window.clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
      resolve();
    };
    timer = window.setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, delayMs);
    signal?.addEventListener("abort", onAbort, { once: true });
    if (signal?.aborted) onAbort();
  });
}

// 기존 Android 호출부와 외부 테스트의 이름을 유지한다.
export function pollAndroidExportStatus(exportJobId: string, onStage?: (stage: string) => void) {
  return pollAsyncExportStatus("android", exportJobId, onStage);
}

// APK 빌드는 보통 수 분이 걸린다. 초반에는 촘촘히 확인해 빠른 실패를 바로 보여 주고,
// 이후에는 간격을 늘려 조회 1건마다 붙는 인증·DB 비용을 줄인다.
// 각 조회는 auth 확인과 export_jobs 조회를 동반하므로 고정 3초는 그대로 낭비가 된다.
export function getExportPollIntervalMs(elapsedMs: number) {
  if (elapsedMs < 30_000) return 3_000;
  if (elapsedMs < 120_000) return 5_000;
  return 10_000;
}

export function getDownloadFileName(contentDisposition: string | null) {
  if (!contentDisposition) return null;
  const encodedMatch = /filename\*=UTF-8''([^;]+)/i.exec(contentDisposition);
  if (encodedMatch?.[1]) {
    try {
      return decodeURIComponent(encodedMatch[1]);
    } catch {
      // Fall back to the ASCII filename below.
    }
  }
  const match = /filename="([^"]+)"/i.exec(contentDisposition);
  return match?.[1] ?? null;
}

/**
 * blob URL 해제를 미루는 시간.
 *
 * `click()`은 다운로드를 시작만 시키고, 브라우저가 실제로 바이트를 읽는 것은 그 뒤다. 같은 실행
 * 단위에서 해제하면 읽기 전에 URL이 무효화될 수 있다 — 데스크톱에서는 대개 살아남지만 처리가
 * 비동기적인 모바일 웹뷰에서는 취소될 수 있다.
 */
const objectUrlReleaseDelayMs = 60_000;

export function triggerDownload(blob: Blob, fileName: string) {
  const href = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = href;
  anchor.download = fileName;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(href), objectUrlReleaseDelayMs);
}

export type ExportManifestSourceFile =
  | { path: string; blob: Blob }
  | { path: string; serverAsset: string }
  | { path: string; catalogAsset: CatalogAssetSelection; resourceRole?: ThemeResourceRole; transform?: CatalogTransform };

// 스케일 타깃 때문에 같은 이미지가 여러 경로로 나간다(Android 슬롯 89개 중 23개).
// Android는 동일한 blob의 field를 공유할 수 있지만, iOS manifest는 경로마다 고유한 field가 필요하다.
export function appendExportFilesToFormData(
  formData: FormData,
  exportFiles: readonly ExportManifestSourceFile[],
  options: { shareBlobFields?: boolean } = {},
) {
  const { shareBlobFields = true } = options;
  const fieldByBlob = new Map<Blob, string>();
  let uploadIndex = 0;

  return exportFiles.map((file) => {
    assertExportManifestSource(file);
    if ("serverAsset" in file) {
      return { path: file.path, serverAsset: file.serverAsset };
    }
    if ("catalogAsset" in file) {
      return {
        path: file.path,
        catalogAsset: parseCatalogAssetSelection(file.catalogAsset),
        ...(file.resourceRole ? { resourceRole: file.resourceRole } : {}),
        ...(file.transform ? { transform: file.transform } : {}),
      };
    }

    const sharedField = shareBlobFields ? fieldByBlob.get(file.blob) : undefined;
    if (sharedField) return { field: sharedField, path: file.path };

    const index = uploadIndex++;
    const field = `file-${index}`;
    if (shareBlobFields) fieldByBlob.set(file.blob, field);
    formData.append(field, new File([file.blob], file.path.split("/").at(-1) ?? `export-${index}`));
    return { field, path: file.path };
  });
}

/**
 * source union은 TypeScript에서 보장하지만 FormData 직전은 외부 경계다. 향후 builder가 새 source를
 * 추가해도 두 source가 동시에 실리는 payload를 서버로 보내지 않도록 런타임에서 한 번 더 확인한다.
 */
export function assertExportManifestSource(file: ExportManifestSourceFile) {
  const sourceCount = ["blob", "serverAsset", "catalogAsset"].filter((key) => key in file).length;
  if (sourceCount !== 1) throw new Error("내보내기 에셋 source가 올바르지 않습니다.");
}

async function createIosExportFormData({
  analysis,
  template,
  templateId,
  exportName,
  mode,
  slots,
  uploads,
  colors,
  selections,
  bubbleGeometry,
  bubbleMarkers,
  bubbleInsets,
  bubbleStretch,
  bubbleFlipX,
  catalogExportUserId,
}: IosExportPayloadOptions) {
  const bubbleEditsBySlotId = Object.fromEntries(
    slots.map((slot) => [
      slot.id,
      {
        geometry: bubbleGeometry[slot.id],
        markers: bubbleMarkers[slot.id],
        insets: bubbleInsets[slot.id],
        stretch: bubbleStretch[slot.id],
        flipX: bubbleFlipX[slot.id],
      },
    ]),
  );

  const exportFiles = await buildIosThemeExportFiles({
    analysis,
    template,
    templateId,
    exportName,
    slots,
    uploads,
    colors,
    selections,
    bubbleEditsBySlotId,
    catalogExportUserId,
  });

  const formData = new FormData();
  const manifest = appendExportFilesToFormData(formData, exportFiles, { shareBlobFields: false });

  formData.append("manifest", JSON.stringify(manifest));
  formData.append("exportName", exportName);
  formData.append("mode", mode);

  return formData;
}

async function createAndroidExportFormData({
  analysis,
  template,
  templateId,
  exportName,
  mode,
  slots,
  uploads,
  colors,
  selections,
  bubbleGeometry,
  bubbleMarkers,
  bubbleInsets,
  bubbleStretch,
  bubbleFlipX,
  catalogExportUserId,
}: AndroidExportPayloadOptions) {
  const bubbleEditsBySlotId = Object.fromEntries(
    slots.map((slot) => [
      slot.id,
      {
        geometry: bubbleGeometry[slot.id],
        markers: bubbleMarkers[slot.id],
        insets: bubbleInsets[slot.id],
        stretch: bubbleStretch[slot.id],
        flipX: bubbleFlipX[slot.id],
      },
    ]),
  );

  const exportFiles = await buildAndroidThemeExportFiles({
    analysis,
    template,
    templateId,
    exportName,
    slots,
    uploads,
    colors,
    selections,
    bubbleEditsBySlotId,
    catalogExportUserId,
  });

  // FormData를 만들기 전에 확인해, 거절될 요청의 `File` 사본과 업로드를 만들지 않는다.
  assertAndroidExportPayloadWithinLimit(exportFiles, slots);

  const formData = new FormData();
  const manifest = appendExportFilesToFormData(formData, exportFiles);

  formData.append("manifest", JSON.stringify(manifest));
  formData.append("exportName", exportName);
  formData.append("mode", mode);

  return formData;
}
