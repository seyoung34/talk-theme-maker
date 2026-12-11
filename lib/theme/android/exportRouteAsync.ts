import { safeTelemetry, recordOperationFailure, setObservationStage } from "@/lib/ops/requestObservation";
import { NextResponse } from "next/server";
import { readSourceTemplateBundleId, readTemplateAttribution } from "@/lib/theme/export/templateAttribution";
import { createExportEnqueueFailureEvent } from "@/lib/ops/eventFactories";
import { scheduleOpsEvent } from "@/lib/ops/dispatcher";
import {
  getCurrentUserOrNull,
  isBillingHoldError,
  isExportAlreadyInProgressError,
  isInsufficientCreditsError,
  isExportDailyLimitError,
  markExportJobBackend,
  prepareExportJobIdentity,
  reserveCreditForExport,
  type ExportMode,
  updateExportJobEnqueueState,
  updateExportJobStage,
} from "@/lib/billing/credits";
import { AndroidBuildEnqueueError, enqueueAndroidBuild } from "@/lib/theme/android/buildJobClient";
import { AndroidExportRequestError, readAndroidBundleUpload } from "@/lib/theme/android/requestShared";
import { AndroidValidationError, validateAndroidApplicationId, validateAndroidVersionName } from "@/lib/theme/android/validation";
import { settleFailedExportJob } from "@/lib/theme/export/asyncExportRoute";
import { recoverStalePendingExportBeforeReservation } from "@/lib/theme/export/asyncExportStatus";
import { elapsedMs } from "@/lib/theme/export/http";
import { getExportRequestTooLargePayload, isExportRequestTooLarge } from "@/lib/theme/exportRequest";
import type { ExportPayloadDetails } from "@/lib/theme/export/payloadUsage";
import { CatalogExportResolutionError, resolveCatalogManifestForExport } from "@/lib/theme/assetCatalog/workerResolve";
import { recordExportCatalogObservation } from "@/lib/theme/assetCatalog/recordExportObservation";

type AndroidExportMode = Extract<ExportMode, "project" | "apk" | "apk-zip">;

export async function handleAsyncAndroidExportRequest(
  request: Request,
  options: { forcedMode?: AndroidExportMode; exportNameField?: string } = {},
) {
  const startedAt = performance.now();
  let mode: AndroidExportMode = options.forcedMode ?? "apk";
  let userId: string | null = null;
  let exportJobId: string | null = null;
  let creditCost: number | null = null;

  try {
    setObservationStage("authentication", "auth");
    const user = await getCurrentUserOrNull();
    if (!user) return NextResponse.json({ error: "로그인이 필요합니다.", reason: "unauthenticated" }, { status: 401 });
    userId = user.id;

    if (isExportRequestTooLarge(request)) return NextResponse.json(getExportRequestTooLargePayload(), { status: 413 });

    setObservationStage("validation", "application");
    const formData = await readFormData(request);
    const manifestRaw = formData.get("manifest");
    if (typeof manifestRaw !== "string") {
      throw new AndroidExportRequestError("missing_manifest", "내보내기 파일 목록이 없습니다.");
    }

    const modeRaw = formData.get("mode");
    mode = options.forcedMode ?? (isAndroidExportMode(modeRaw) ? modeRaw : "apk");
    if (mode !== "apk") {
      return NextResponse.json({ error: "Cloudflare 내보내기는 APK 비동기 빌드만 지원합니다.", reason: "unsupported_export_mode" }, { status: 400 });
    }

    const exportNameRaw = formData.get(options.exportNameField ?? "exportName");
    const versionNameRaw = formData.get("versionName");
    const exportName = typeof exportNameRaw === "string" && exportNameRaw.trim() ? exportNameRaw.trim() : "kakaotalk-theme";
    const versionName = typeof versionNameRaw === "string" && versionNameRaw.trim() ? versionNameRaw.trim() : undefined;
    if (versionName) validateAndroidVersionName(versionName);

    const themeIdRaw = formData.get("themeId");
    const themeId = typeof themeIdRaw === "string" && themeIdRaw.trim() ? themeIdRaw.trim().slice(0, 120) : "unknown";
    const { manifest, files, inputBytes } = await readAndroidBundleUpload(formData, manifestRaw);
    const resolved = await resolveCatalogManifestForExport({ manifest, uploadedInputBytes: inputBytes, platform: "android", userId });
    setObservationStage("reservation", "database");
    await recoverStalePendingExportBeforeReservation(userId);
    setObservationStage("reservation", "database");
    const reservation = await reserveCreditForExport({
      ...readTemplateAttribution(formData),
      sourceSystemTemplateBundleId: readSourceTemplateBundleId(formData),
      userId,
      platform: "android",
      mode,
      inputFileCount: files.length,
      inputBytes,
      referencedAssetBytes: resolved.referencedAssetBytes,
      referencedAssetFileCount: resolved.referencedAssetFileCount,
    });
    exportJobId = reservation.exportJobId;
    await recordExportCatalogObservation(exportJobId, resolved.observedAdminAssetIds, resolved.hasUnobservedSources);
    setObservationStage("reservation", "database", exportJobId);
    await markExportJobBackend({ userId, exportJobId, backend: "cloud_run" });

    const identity = await prepareExportJobIdentity({ userId, exportJobId, exportName });
    creditCost = identity.creditCost;
    if (!identity.applicationId) throw new AndroidExportRequestError("missing_application_id", "Android 앱 식별자를 발급하지 못했습니다.");
    validateAndroidApplicationId(identity.applicationId);
    await updateExportJobStage({ userId, exportJobId, stage: "preparing" });
    await updateExportJobEnqueueState({ userId, exportJobId, state: "uploading" });

    await enqueueAndroidBuild({
      exportJobId,
      userId,
      themeId,
      options: { mode, exportName, versionName, applicationId: identity.applicationId },
      manifest: resolved.manifest,
      files,
    }, {
      attempt: 0,
      progress: {
        onInputReady: async () => {
          await requirePendingEnqueueState({ userId: userId!, exportJobId: exportJobId!, state: "input_ready", inputCompletedAt: new Date().toISOString() });
        },
        onTriggering: async () => {
          await requirePendingEnqueueState({ userId: userId!, exportJobId: exportJobId!, state: "triggering" });
        },
        onTriggered: async (result) => {
          const now = new Date().toISOString();
          setObservationStage("jobs_enqueue", "database", exportJobId);
          await updateExportJobEnqueueState({
            userId: userId!,
            exportJobId: exportJobId!,
            state: result.operationName ? "triggered" : "trigger_ambiguous",
            builderOperationName: result.operationName,
            triggeredAt: now,
            lastHeartbeatAt: now,
            recoveryReason: result.operationName ? null : "missing_cloud_run_operation_name",
          }).catch(() => { recordOperationFailure("jobs_enqueue_failed"); });
        },
      },
    });

    logAndroidExport("info", "enqueued", {
      exportJobId,
      exportNumber: identity.exportNumber,
      mode,
      inputFileCount: files.length,
      inputBytes,
      referencedAssetBytes: resolved.referencedAssetBytes,
      referencedAssetFileCount: resolved.referencedAssetFileCount,
      uniqueReferencedAssetBytes: resolved.uniqueReferencedAssetBytes,
      logicalInputBytes: inputBytes + resolved.referencedAssetBytes,
      durationMs: elapsedMs(startedAt),
    });
    return NextResponse.json(
      { exportJobId, creditCost, exportNumber: identity.exportNumber, applicationId: identity.applicationId, status: "queued" },
      { status: 202 },
    );
  } catch (error) {
    if (error instanceof AndroidBuildEnqueueError && error.code === "build_cancelled") {
      logAndroidExport("info", "cancelled_during_enqueue", { exportJobId, mode, durationMs: elapsedMs(startedAt) });
      return NextResponse.json({ exportJobId, creditCost, status: "cancelled" }, { status: 202 });
    }
    if (error instanceof AndroidBuildEnqueueError && error.ambiguous && userId && exportJobId) {
      setObservationStage("jobs_enqueue", "database", exportJobId);
      await updateExportJobEnqueueState({
        userId,
        exportJobId,
        state: "trigger_ambiguous",
        triggeredAt: new Date().toISOString(),
        recoveryReason: "ambiguous_cloud_run_response",
      }).catch(() => { recordOperationFailure("jobs_enqueue_failed"); });
      logAndroidExport("warn", "enqueue_ambiguous", {
        exportJobId,
        mode,
        durationMs: elapsedMs(startedAt),
        errorCode: error.code,
      });
      return NextResponse.json({ exportJobId, creditCost, status: "queued", recoveryPending: true }, { status: 202 });
    }
    const failure = classifyFailure(error);
    if (failure.status >= 500) recordOperationFailure(error instanceof AndroidBuildEnqueueError ? error.code : failure.code, failure.status, error);
    const durationMs = elapsedMs(startedAt);
    const failureEvent = failure.status >= 500 ? safeTelemetry(() => createExportEnqueueFailureEvent({ platform: "android", exportJobId, errorCode: error instanceof AndroidBuildEnqueueError ? error.code : failure.code, durationMs })) : null;
    let refunded = false;
    if (userId && exportJobId) {
      refunded = await settleFailedExportJob({
        userId,
        exportJobId,
        errorCode: error instanceof AndroidBuildEnqueueError ? error.code : failure.code,
        errorMessage: failure.message,
        durationMs,
      }, "android-export");
    }
    logAndroidExport(failure.status >= 500 ? "error" : "warn", "failed", {
      exportJobId,
      mode,
      durationMs,
      errorCode: failure.code,
      // 용량 거절은 `warn`이라 알림에 걸리지 않는다. 어느 정도 넘었는지는 로그에서 바로 읽을 수 있어야 한다.
      ...(failure.details ? { payloadBytes: failure.details.totalBytes, payloadMaxBytes: failure.details.maxBytes } : {}),
    });
    if (failureEvent) safeTelemetry(() => scheduleOpsEvent(failureEvent));
    return NextResponse.json(
      {
        error: failure.message,
        reason: failure.code,
        ...(failure.details ? { details: failure.details } : {}),
        ...(refunded ? { refunded: creditCost !== 0, freeQuotaRestored: creditCost === 0, creditCost } : {}),
      },
      { status: failure.status },
    );
  }
}

async function requirePendingEnqueueState({
  userId,
  exportJobId,
  state,
  builderOperationName,
  inputCompletedAt,
  triggeredAt,
  lastHeartbeatAt,
}: {
  userId: string;
  exportJobId: string;
  state: Parameters<typeof updateExportJobEnqueueState>[0]["state"];
  builderOperationName?: string | null;
  inputCompletedAt?: string | null;
  triggeredAt?: string | null;
  lastHeartbeatAt?: string | null;
}) {
  setObservationStage("jobs_enqueue", "database", exportJobId);
  const updated = await updateExportJobEnqueueState({
    userId,
    exportJobId,
    state,
    builderOperationName,
    inputCompletedAt,
    triggeredAt,
    lastHeartbeatAt,
  });
  if (!updated) throw new AndroidBuildEnqueueError("build_cancelled", "내보내기 작업이 취소되었습니다.");
}

async function readFormData(request: Request) {
  try {
    return await request.formData();
  } catch {
    throw new AndroidExportRequestError("invalid_form_data", "업로드 데이터를 읽지 못했습니다. 파일 크기를 확인한 후 다시 시도해 주세요.");
  }
}

function classifyFailure(error: unknown): { code: string; message: string; status: number; details?: ExportPayloadDetails } {
  if (error instanceof AndroidExportRequestError) return { code: error.code, message: error.message, status: error.status, details: error.details };
  if (error instanceof AndroidValidationError) return { code: error.code, message: error.message, status: error.status };
  if (error instanceof CatalogExportResolutionError) return { code: error.code, message: error.message, status: error.status };
  if (isExportDailyLimitError(error)) return { code: "export_daily_limit", message: "오늘의 무료 내보내기 횟수를 모두 사용했습니다.", status: 429 };
  if (isInsufficientCreditsError(error)) return { code: "insufficient_credits", message: "크레딧이 부족합니다.", status: 402 };
  if (isBillingHoldError(error)) return { code: "billing_hold", message: "환불 조정 중인 계정입니다. 고객지원에 문의해 주세요.", status: 409 };
  if (isExportAlreadyInProgressError(error)) {
    return { code: "export_already_in_progress", message: "이미 진행 중인 내보내기가 있습니다. 완료 후 다시 시도해 주세요.", status: 409 };
  }
  return { code: "android_export_failed", message: "Android 내보내기에 실패했습니다. 잠시 후 다시 시도해 주세요.", status: 500 };
}

function isAndroidExportMode(value: FormDataEntryValue | null): value is AndroidExportMode {
  return value === "project" || value === "apk" || value === "apk-zip";
}

function logAndroidExport(level: "info" | "warn" | "error", event: string, details: Record<string, unknown>) {
  console[level](`[android-export] ${JSON.stringify({ event, ...details })}`);
}
