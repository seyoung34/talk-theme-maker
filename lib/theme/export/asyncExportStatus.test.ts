import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { recoverStalePendingExportBeforeReservation, resolveExportDownload, resolveExportSettlement, resolveExportStatus } from "@/lib/theme/export/asyncExportStatus";
import { BuildEnqueueError } from "@/lib/theme/export/buildJobClient";
import { setObservationStage, withRequestObservation } from "@/lib/ops/requestObservation";

const mocks = vi.hoisted(() => ({
  from: vi.fn(),
  maybeSingle: vi.fn(),
  completeExportJob: vi.fn(),
  failExportJob: vi.fn(),
  failExportJobIfPending: vi.fn(),
  cancelExportJob: vi.fn(),
  claimExportRecovery: vi.fn(),
  updateExportJobEnqueueState: vi.fn(),
  getBuilderAccessToken: vi.fn(),
  invalidateBuilderAccessToken: vi.fn(),
  readBuilderConfig: vi.fn(),
  findBuilderExecution: vi.fn(),
  inspectBuilderInput: vi.fn(),
  runBuilderJob: vi.fn(),
  scheduleOpsEvent: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createAdminClient: () => ({ from: mocks.from }),
}));
vi.mock("@/lib/billing/credits", () => ({
  completeExportJob: mocks.completeExportJob,
  failExportJobIfPending: mocks.failExportJobIfPending,
  cancelExportJob: mocks.cancelExportJob,
  claimExportRecovery: mocks.claimExportRecovery,
  updateExportJobEnqueueState: mocks.updateExportJobEnqueueState,
}));
vi.mock("@/lib/theme/export/buildJobClient", async (original) => ({
  BuildEnqueueError: (await original<typeof import("@/lib/theme/export/buildJobClient")>()).BuildEnqueueError,
  getBuilderAccessToken: mocks.getBuilderAccessToken,
  invalidateBuilderAccessToken: mocks.invalidateBuilderAccessToken,
  readBuilderConfig: mocks.readBuilderConfig,
  findBuilderExecution: mocks.findBuilderExecution,
  inspectBuilderInput: mocks.inspectBuilderInput,
  runBuilderJob: mocks.runBuilderJob,
}));
vi.mock("@/lib/ops/dispatcher", () => ({ scheduleOpsEvent: mocks.scheduleOpsEvent }));

describe("resolveExportStatus watchdog transition and enqueue recovery", () => {
  beforeEach(() => {
    for (const mock of Object.values(mocks)) mock.mockReset();
    const query = { select: vi.fn(), eq: vi.fn(), order: vi.fn(), limit: vi.fn(), maybeSingle: mocks.maybeSingle };
    query.select.mockReturnValue(query);
    query.eq.mockReturnValue(query);
    query.order.mockReturnValue(query);
    query.limit.mockReturnValue(query);
    mocks.from.mockReturnValue(query);
    mocks.readBuilderConfig.mockReturnValue({
      projectId: "project",
      inputBucket: "input-bucket",
      jobRegion: "asia-northeast3",
      jobName: "android-builder",
      outputBucket: "output-bucket",
      builderServiceAccount: "builder@example.iam.gserviceaccount.com",
    });
    mocks.getBuilderAccessToken.mockResolvedValue("builder-token");
    vi.stubEnv("ANDROID_EXPORT_WATCHDOG_MS", "1");
    vi.stubEnv("IOS_EXPORT_WATCHDOG_MS", "1");
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("returns an absolute GCS signed URL with a once-encoded Korean APK name", async () => {
    const fileName = "보노보노.apk";
    mocks.maybeSingle.mockResolvedValue({ data: pendingRow({ status: "succeeded", file_name: fileName }) });
    const fetchMock = vi.fn().mockResolvedValueOnce(new Response(null))
      .mockResolvedValueOnce(Response.json({ signedBlob: btoa("sig") }));
    vi.stubGlobal("fetch", fetchMock);
    const result = await resolveExportDownload("user-1", "job-1", "android");
    expect(fetchMock.mock.calls[0][0]).toBe(
      "https://storage.googleapis.com/storage/v1/b/output-bucket/o/" + encodeURIComponent("job-1/" + fileName),
    );
    expect(result).toEqual({ kind: "ready", fileName, downloadUrl: expect.any(String) });
    if (result.kind !== "ready") throw new Error("expected ready download");
    const url = new URL(result.downloadUrl);
    expect(url.origin).toBe("https://storage.googleapis.com");
    expect(url.pathname).toBe("/output-bucket/job-1/" + encodeURIComponent(fileName));
    expect(url.searchParams.get("X-Goog-SignedHeaders")).toBe("host");
    expect(url.searchParams.get("X-Goog-Signature")).toBe("736967");
  });

  function pendingRow(overrides: Record<string, unknown> = {}) {
    return {
      id: "job-1",
      user_id: "user-1",
      platform: "android",
      status: "pending",
      stage: "building",
      file_name: null,
      error: null,
      error_code: null,
      created_at: new Date(Date.now() - 10_000).toISOString(),
      enqueue_state: "running",
      enqueue_attempt: 0,
      builder_operation_name: null,
      builder_execution_name: null,
      input_completed_at: null,
      triggered_at: null,
      builder_started_at: null,
      last_heartbeat_at: null,
      recovery_reason: null,
      cancel_requested_at: null,
      ...overrides,
    };
  }

  it("captures signing authentication failures without exposing raw provider errors", async () => {
    const jobId = "11111111-1111-1111-1111-111111111111";
    mocks.maybeSingle.mockResolvedValue({ data: pendingRow({ id: jobId, status: "succeeded", file_name: "theme.apk" }), error: null });
    const failure = new Error("secret-token private@example.test https://signed.test/?token=private");
    mocks.getBuilderAccessToken.mockRejectedValue(failure);
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await expect(withRequestObservation(new Request("https://site.test/?private=yes", { headers: { "cf-ray": "0123456789abcdef-LAX" } }), "/api/export/android/status", "export.status", () => resolveExportStatus("user-private", jobId, "android"))).rejects.toBe(failure);
    const entry = log.mock.calls[0][0] as Record<string, unknown>;
    expect(entry).toMatchObject({ event: "operation_failed", correlationId: "0123456789abcdef-LAX", stage: "signing", dependency: "gcp_auth", exportJobId: jobId, errorCode: "signing_failed" });
    expect(JSON.stringify(log.mock.calls)).not.toMatch(/secret-token|private@example|signed\.test|user-private|private=yes/);
    expect(mocks.failExportJobIfPending).not.toHaveBeenCalled();
  });

  it("isolates stale recovery so a subsequent reservation failure never names the old job", async () => {
    const oldJob = "11111111-1111-1111-1111-111111111111";
    mocks.maybeSingle.mockResolvedValue({ data: pendingRow({ id: oldJob, status: "succeeded", file_name: "theme.apk" }), error: null });
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await expect(withRequestObservation(new Request("https://site.test", { headers: { "cf-ray": "0123456789abcdef-LAX" } }), "/api/export/android", "export.enqueue", async () => {
      await recoverStalePendingExportBeforeReservation("user-private");
      throw new Error("reservation-secret");
    })).rejects.toThrow("reservation-secret");
    const entry = log.mock.calls[0][0] as Record<string, unknown>;
    expect(entry).not.toHaveProperty("exportJobId");
    expect(JSON.stringify(entry)).not.toContain("reservation-secret");
  });

  it("keeps incomplete history pending before the deadline, then times out without re-enqueueing", async () => {
    vi.useFakeTimers();
    vi.stubEnv("ANDROID_EXPORT_WATCHDOG_MS", String(25 * 60_000));
    const row = pendingRow({ created_at: new Date(Date.now() - 11 * 60_000).toISOString(), enqueue_state: "input_ready" });
    mocks.maybeSingle.mockResolvedValue({ data: row, error: null });
    mocks.findBuilderExecution.mockRejectedValue(new BuildEnqueueError("builder_execution_lookup_incomplete", "incomplete"));
    mocks.failExportJobIfPending.mockResolvedValue({ transitioned: true, status: "failed", balance: 1 });
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 404 })));
    for (let tick = 0; tick < 2; tick++) {
      expect(await resolveExportSettlement("user-1", "job-1", "android", { executionLookupPages: 5 })).toEqual({ kind: "pending", stage: "building" });
      vi.setSystemTime(Date.now() + 5 * 60_000);
    }
    expect(mocks.failExportJobIfPending).not.toHaveBeenCalled();
    vi.setSystemTime(Date.now() + 5 * 60_000);
    expect(await resolveExportSettlement("user-1", "job-1", "android", { executionLookupPages: 5 })).toMatchObject({ kind: "failed", reason: "build_watchdog_timeout" });
    expect(mocks.failExportJobIfPending).toHaveBeenCalledTimes(1);
    expect(mocks.scheduleOpsEvent).toHaveBeenCalledTimes(1);
    expect(mocks.inspectBuilderInput).not.toHaveBeenCalled();
    expect(mocks.claimExportRecovery).not.toHaveBeenCalled();
    expect(mocks.runBuilderJob).not.toHaveBeenCalled();
  });

  it("preserves a concurrent completion when incomplete history reaches the watchdog", async () => {
    mocks.maybeSingle.mockResolvedValueOnce({ data: pendingRow({ created_at: new Date(Date.now() - 30 * 60_000).toISOString(), enqueue_state: "input_ready" }), error: null })
      .mockResolvedValueOnce({ data: pendingRow({ status: "succeeded", file_name: "theme.apk" }), error: null });
    mocks.findBuilderExecution.mockRejectedValue(new BuildEnqueueError("builder_execution_lookup_incomplete", "incomplete"));
    mocks.failExportJobIfPending.mockResolvedValue({ transitioned: false, status: "succeeded", balance: 0 });
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 404 })));
    expect(await resolveExportSettlement("user-1", "job-1", "android")).toEqual({ kind: "completed", fileName: "theme.apk" });
    expect(mocks.scheduleOpsEvent).not.toHaveBeenCalled();
    expect(mocks.runBuilderJob).not.toHaveBeenCalled();
  });

  it("does not turn an execution lookup outage into a timeout refund", async () => {
    mocks.maybeSingle.mockResolvedValue({ data: pendingRow({ created_at: new Date(Date.now() - 30 * 60_000).toISOString(), enqueue_state: "input_ready" }), error: null });
    const error = new BuildEnqueueError("builder_execution_lookup_failed", "unavailable");
    mocks.findBuilderExecution.mockRejectedValue(error);
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 404 })));
    await expect(resolveExportSettlement("user-1", "job-1", "android")).rejects.toBe(error);
    expect(mocks.failExportJobIfPending).not.toHaveBeenCalled();
    expect(mocks.runBuilderJob).not.toHaveBeenCalled();
  });

  it("settles a successful result without authenticating again or signing a URL", async () => {
    mocks.maybeSingle.mockResolvedValue({ data: pendingRow(), error: null });
    mocks.completeExportJob.mockResolvedValue(0);
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ status: "success", export_job_id: "job-1", fileName: "theme.apk", bytes: 123, output_path: "job-1/theme.apk" })));
    vi.stubGlobal("fetch", fetchMock);
    expect(await resolveExportSettlement("user-1", "job-1", "android")).toEqual({ kind: "completed", fileName: "theme.apk" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toContain("result.json");
    expect(mocks.getBuilderAccessToken).toHaveBeenCalledTimes(1);
    expect(mocks.completeExportJob).toHaveBeenCalledTimes(1);
  });

  it("returns a concurrently completed settlement without signing or a watchdog alert", async () => {
    mocks.maybeSingle.mockResolvedValueOnce({ data: pendingRow(), error: null })
      .mockResolvedValueOnce({ data: pendingRow({ status: "succeeded", file_name: "theme.apk" }), error: null });
    mocks.failExportJobIfPending.mockResolvedValue({ transitioned: false, status: "succeeded", balance: 0 });
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 404 }));
    vi.stubGlobal("fetch", fetchMock);
    expect(await resolveExportSettlement("user-1", "job-1", "android")).toEqual({ kind: "completed", fileName: "theme.apk" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(mocks.scheduleOpsEvent).not.toHaveBeenCalled();
  });

  it("does no external work for an already completed settlement", async () => {
    mocks.maybeSingle.mockResolvedValue({ data: pendingRow({ status: "succeeded", file_name: "theme.apk" }), error: null });
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    expect(await resolveExportSettlement("user-1", "job-1", "android")).toEqual({ kind: "completed", fileName: "theme.apk" });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(mocks.getBuilderAccessToken).not.toHaveBeenCalled();
  });

  it("evicts a GCS-rejected token without retrying the request or settling billing", async () => {
    mocks.maybeSingle.mockResolvedValue({ data: pendingRow(), error: null });
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 401 }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(resolveExportSettlement("user-1", "job-1", "android")).rejects.toThrow("gcs_result_read_failed");
    expect(mocks.invalidateBuilderAccessToken).toHaveBeenCalledWith("builder-token");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(mocks.completeExportJob).not.toHaveBeenCalled();
    expect(mocks.failExportJobIfPending).not.toHaveBeenCalled();
  });

  it("shows a concurrently completed job without sending a watchdog alert", async () => {
    mocks.maybeSingle
      .mockResolvedValueOnce({ data: pendingRow(), error: null })
      .mockResolvedValueOnce({
        data: { ...pendingRow(), status: "succeeded", file_name: "theme.apk" },
        error: null,
      });
    mocks.failExportJobIfPending.mockResolvedValue({ transitioned: false, status: "succeeded", balance: 0 });
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).includes("/storage/v1/")) return new Response(null, { status: 404 });
      return new Response(JSON.stringify({ signedBlob: btoa("signature") }), { status: 200 });
    }));

    const result = await resolveExportStatus("user-1", "job-1", "android");

    expect(result.kind).toBe("completed");
    expect(mocks.scheduleOpsEvent).not.toHaveBeenCalled();
  });

  it("returns a concurrently cancelled job as failed instead of pending", async () => {
    mocks.maybeSingle
      .mockResolvedValueOnce({ data: pendingRow(), error: null })
      .mockResolvedValueOnce({
        data: pendingRow({
          status: "failed",
          stage: "failed",
          error: "내보내기 작업이 취소되었습니다.",
          error_code: "build_cancelled",
        }),
        error: null,
      });
    mocks.completeExportJob.mockRejectedValue(new Error("export_job_not_pending"));
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({
      status: "success",
      export_job_id: "job-1",
      output_path: "job-1/theme.apk",
      fileName: "theme.apk",
      bytes: 123,
    }), { status: 200 })));

    await expect(resolveExportStatus("user-1", "job-1", "android")).resolves.toEqual({
      kind: "failed",
      error: "내보내기 작업이 취소되었습니다.",
      reason: "build_cancelled",
    });
    expect(mocks.scheduleOpsEvent).not.toHaveBeenCalled();
  });

  it("returns the persisted cancellation when it wins a failed-result settlement race", async () => {
    mocks.maybeSingle
      .mockResolvedValueOnce({ data: pendingRow(), error: null })
      .mockResolvedValueOnce({
        data: pendingRow({
          status: "failed",
          stage: "failed",
          error: "내보내기 작업이 취소되었습니다.",
          error_code: "build_cancelled",
        }),
        error: null,
      });
    mocks.failExportJobIfPending.mockResolvedValue({ transitioned: false, status: "failed", balance: 1 });
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({
      status: "failed",
      export_job_id: "job-1",
      errorCode: "android_build_failed",
    }), { status: 200 })));

    await expect(resolveExportStatus("user-1", "job-1", "android")).resolves.toEqual({
      kind: "failed",
      error: "내보내기 작업이 취소되었습니다.",
      reason: "build_cancelled",
    });
    expect(mocks.scheduleOpsEvent).not.toHaveBeenCalled();
  });

  it("sends the watchdog alert only when this call wins the failure transition", async () => {
    mocks.maybeSingle.mockResolvedValueOnce({ data: pendingRow(), error: null });
    mocks.failExportJobIfPending.mockResolvedValue({ transitioned: true, status: "failed", balance: 0 });
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 404 })));

    const result = await resolveExportStatus("user-1", "job-1", "android");

    expect(result).toMatchObject({ kind: "failed", reason: "build_watchdog_timeout" });
    expect(mocks.scheduleOpsEvent).toHaveBeenCalledOnce();
    expect(mocks.scheduleOpsEvent.mock.calls[0][0]).toMatchObject({ type: "export.watchdog_timeout" });
  });

  it("keeps the GCS timeout active until the result body finishes", async () => {
    vi.useFakeTimers();
    let streamController: ReadableStreamDefaultController<Uint8Array> | undefined;
    vi.stubGlobal("fetch", vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          streamController = controller;
          controller.enqueue(new TextEncoder().encode("{"));
        },
      });
      init?.signal?.addEventListener("abort", () => {
        streamController?.error(new DOMException("The operation was aborted.", "AbortError"));
      });
      return new Response(stream, { status: 200, headers: { "content-type": "application/json" } });
    }));
    mocks.maybeSingle.mockResolvedValueOnce({ data: pendingRow(), error: null });

    const request = resolveExportStatus("user-1", "job-1", "android");
    const rejection = expect(request).rejects.toThrow("gcs_result_read_timeout");
    await vi.advanceTimersByTimeAsync(15_000);

    await rejection;
  });

  it("uses the one recovery retry only after the input is complete and no execution exists", async () => {
    mocks.maybeSingle.mockResolvedValueOnce({ data: pendingRow({
      created_at: new Date(Date.now() - 11 * 60 * 1000).toISOString(),
      enqueue_state: "input_ready",
    }), error: null });
    mocks.findBuilderExecution.mockResolvedValue(null);
    mocks.inspectBuilderInput.mockResolvedValue({ complete: true, expectedObjectNames: [], actualObjectNames: [], missingObjectNames: [] });
    mocks.claimExportRecovery.mockResolvedValue({ claimed: true, status: "pending", enqueueState: "triggering", enqueueAttempt: 1 });
    mocks.runBuilderJob.mockResolvedValue({ operationName: "operations/recovered" });
    mocks.updateExportJobEnqueueState.mockResolvedValue(true);
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 404 })));

    const result = await resolveExportStatus("user-1", "job-1", "android");

    expect(result).toEqual({ kind: "pending", stage: "queued" });
    expect(mocks.claimExportRecovery).toHaveBeenCalledWith({ userId: "user-1", exportJobId: "job-1", expectedAttempt: 0 });
    expect(mocks.runBuilderJob).toHaveBeenCalledWith(expect.anything(), "builder-token", expect.objectContaining({
      exportJobId: "job-1",
      attempt: 1,
    }));
  });

  it.each(["cloud_run", "database"] as const)("preserves recovery %s failure before refund changes its observation", async (dependency) => {
    const jobId = "11111111-1111-1111-1111-111111111111";
    mocks.maybeSingle.mockResolvedValue({ data: pendingRow({
      id: jobId, created_at: new Date(Date.now() - 11 * 60_000).toISOString(), enqueue_state: "input_ready",
    }), error: null });
    mocks.findBuilderExecution.mockResolvedValue(null);
    mocks.inspectBuilderInput.mockResolvedValue({ complete: true });
    mocks.claimExportRecovery.mockResolvedValue({ claimed: true, enqueueAttempt: 1 });
    const error = dependency === "cloud_run"
      ? new BuildEnqueueError("job_run_failed", "private-token")
      : new TypeError("private-token");
    mocks.runBuilderJob.mockResolvedValue({ operationName: "operations/recovered" });
    if (dependency === "cloud_run") mocks.runBuilderJob.mockRejectedValue(error);
    else mocks.updateExportJobEnqueueState.mockRejectedValue(error);
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    mocks.failExportJobIfPending.mockImplementation(async () => {
      expect(log).toHaveBeenCalledOnce();
      setObservationStage("settlement", "database", jobId);
      return { transitioned: true, status: "failed" };
    });
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 404 })));
    const result = await withRequestObservation(new Request("https://site.test"), "/api/export/android/status", "export.status",
      () => resolveExportSettlement("user-private", jobId, "android"));
    expect(result).toMatchObject({ kind: "failed", reason: "enqueue_recovery_failed" });
    expect(log.mock.calls[0][0]).toMatchObject({
      stage: "jobs_enqueue", dependency, exportJobId: jobId,
      errorCode: dependency === "cloud_run" ? "job_run_failed" : "jobs_enqueue_failed",
    });
    expect(mocks.scheduleOpsEvent.mock.calls[0][0].details).toMatchObject({
      stage: "jobs_enqueue", dependency, errorCode: "enqueue_recovery_failed",
    });
    expect(JSON.stringify([log.mock.calls, mocks.scheduleOpsEvent.mock.calls])).not.toMatch(/private-token|user-private/);
    expect(mocks.runBuilderJob).toHaveBeenCalledOnce();
    expect(mocks.failExportJobIfPending).toHaveBeenCalledOnce();
  });

  it("starts recovery at the ten-minute reservation cutoff without failing an active build", async () => {
    vi.stubEnv("ANDROID_EXPORT_WATCHDOG_MS", "1500000");
    mocks.maybeSingle.mockResolvedValueOnce({ data: pendingRow({
      created_at: new Date(Date.now() - 11 * 60 * 1000).toISOString(),
      enqueue_state: "input_ready",
    }), error: null });
    mocks.findBuilderExecution.mockResolvedValue(null);
    mocks.inspectBuilderInput.mockResolvedValue({ complete: true, expectedObjectNames: [], actualObjectNames: [], missingObjectNames: [] });
    mocks.claimExportRecovery.mockResolvedValue({ claimed: true, status: "pending", enqueueState: "triggering", enqueueAttempt: 1 });
    mocks.runBuilderJob.mockResolvedValue({ operationName: "operations/recovered-at-reservation-cutoff" });
    mocks.updateExportJobEnqueueState.mockResolvedValue(true);
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 404 })));

    const result = await resolveExportStatus("user-1", "job-1", "android");

    expect(result).toEqual({ kind: "pending", stage: "queued" });
    expect(mocks.runBuilderJob).toHaveBeenCalledOnce();
    expect(mocks.failExportJobIfPending).not.toHaveBeenCalled();
  });

  it("recovers a stale pending export before a new reservation is attempted", async () => {
    const createdAt = new Date(Date.now() - 11 * 60 * 1000).toISOString();
    mocks.maybeSingle
      .mockResolvedValueOnce({ data: { id: "job-1", platform: "android", created_at: createdAt }, error: null })
      .mockResolvedValueOnce({ data: pendingRow({ created_at: createdAt, enqueue_state: "input_ready" }), error: null });
    mocks.findBuilderExecution.mockResolvedValue(null);
    mocks.inspectBuilderInput.mockResolvedValue({ complete: true, expectedObjectNames: [], actualObjectNames: [], missingObjectNames: [] });
    mocks.claimExportRecovery.mockResolvedValue({ claimed: true, status: "pending", enqueueState: "triggering", enqueueAttempt: 1 });
    mocks.runBuilderJob.mockResolvedValue({ operationName: "operations/recovered-before-reservation" });
    mocks.updateExportJobEnqueueState.mockResolvedValue(true);
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 404 })));

    await recoverStalePendingExportBeforeReservation("user-1");

    expect(mocks.runBuilderJob).toHaveBeenCalledOnce();
    expect(mocks.failExportJobIfPending).not.toHaveBeenCalled();
  });

  it("keeps an already-triggered build pending until the longer watchdog timeout", async () => {
    vi.stubEnv("ANDROID_EXPORT_WATCHDOG_MS", "1500000");
    mocks.maybeSingle.mockResolvedValueOnce({ data: pendingRow({
      created_at: new Date(Date.now() - 11 * 60 * 1000).toISOString(),
      enqueue_state: "triggered",
      builder_operation_name: "operations/active-build",
    }), error: null });
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 404 })));

    const result = await resolveExportStatus("user-1", "job-1", "android");

    expect(result).toEqual({ kind: "pending", stage: "building" });
    expect(mocks.failExportJobIfPending).not.toHaveBeenCalled();
  });

  it("uses the same one-time recovery retry for an iOS export", async () => {
    mocks.maybeSingle.mockResolvedValueOnce({ data: pendingRow({
      platform: "ios",
      created_at: new Date(Date.now() - 11 * 60 * 1000).toISOString(),
      enqueue_state: "input_ready",
    }), error: null });
    mocks.findBuilderExecution.mockResolvedValue(null);
    mocks.inspectBuilderInput.mockResolvedValue({ complete: true, expectedObjectNames: [], actualObjectNames: [], missingObjectNames: [] });
    mocks.claimExportRecovery.mockResolvedValue({ claimed: true, status: "pending", enqueueState: "triggering", enqueueAttempt: 1 });
    mocks.runBuilderJob.mockResolvedValue({ operationName: "operations/ios-recovered" });
    mocks.updateExportJobEnqueueState.mockResolvedValue(true);
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 404 })));

    const result = await resolveExportStatus("user-1", "job-1", "ios");

    expect(result).toEqual({ kind: "pending", stage: "queued" });
    expect(mocks.readBuilderConfig).toHaveBeenCalledWith({ platform: "ios" });
    expect(mocks.claimExportRecovery).toHaveBeenCalledWith({ userId: "user-1", exportJobId: "job-1", expectedAttempt: 0 });
    expect(mocks.runBuilderJob).toHaveBeenCalledWith(expect.anything(), "builder-token", expect.objectContaining({
      exportJobId: "job-1",
      attempt: 1,
    }));
  });

  it("settles a requested cancellation without publishing a failure alert", async () => {
    mocks.maybeSingle
      .mockResolvedValueOnce({ data: pendingRow({ cancel_requested_at: new Date().toISOString() }), error: null })
      .mockResolvedValueOnce({ data: pendingRow({ status: "failed", stage: "failed", error: "내보내기 작업이 취소되었습니다.", error_code: "build_cancelled" }), error: null });
    mocks.cancelExportJob.mockResolvedValue({ transitioned: true, status: "failed", balance: 1 });

    const result = await resolveExportStatus("user-1", "job-1", "android");

    expect(result).toMatchObject({ kind: "failed", reason: "build_cancelled" });
    expect(mocks.cancelExportJob).toHaveBeenCalledOnce();
    expect(mocks.scheduleOpsEvent).not.toHaveBeenCalled();
  });
});
