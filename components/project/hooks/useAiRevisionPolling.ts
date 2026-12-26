"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AiEngineClientError, downloadAiJobResult, getAiJobStatus, requestAiRevision, type EditableKind } from "@/lib/theme/engineResult/client";
import { revisionReasonKo } from "@/lib/theme/engineResult/aiProject";
import { revisionSnapshot } from "@/lib/theme/engineResult/revisionSnapshot";

import { classifyAiFailure } from "@/lib/theme/engineResult/failureKind";
import { editableKindLabels } from "@/lib/theme/engineResult/editTargets";
import { createRevisionResultReporter, trackAiInteraction } from "@/lib/analytics/aiFunnel";
import type { AiJobState } from "./useAiJobState";
import type { AiRestoreControls } from "./useAiRestore";
import type { AiRevisionPhase, AiRevisionInput, AiRevisionStaged } from "./useAiJob";

type RevisionOptions = { appliedRevision: number; chargedCredits?: number; reuse?: ReadonlyMap<string, Blob> };

export function useAiRevisionPolling({
  staged, appendThread, panelOpenRef, setUnreadReady, setCanRetry, setNotice, platformRef, config,
}: AiJobState, { restoreRef, cancelRestore }: AiRestoreControls) {
  const [revisionPhase, setRevisionPhase] = useState<AiRevisionPhase>({ phase: "idle" });
  const revisionController = useRef<AbortController | null>(null);
  const stagedRef = useRef(staged);
  stagedRef.current = staged;
  const revisionCache = useRef<{ jobId: string; files: Map<string, Blob> } | null>(null);
  const revisionEpoch = useRef(0);
  const revisionTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const revisionReporter = useRef<ReturnType<typeof createRevisionResultReporter> | undefined>(undefined);
  const reportedRevisionIds = useRef(new Set<string>());
  const revisionReporters = useRef(new Map<string, ReturnType<typeof createRevisionResultReporter>>());
  const lastRevisionRef = useRef<{ input: AiRevisionInput; key: string; opts: RevisionOptions } | null>(null);
  const cancelRevisionPolling = useCallback(() => {
    revisionEpoch.current += 1;
    revisionController.current?.abort();
    if (revisionTimer.current !== null) clearTimeout(revisionTimer.current);
    revisionTimer.current = null;
  }, []);
  useEffect(() => cancelRevisionPolling, [cancelRevisionPolling]);
  const clearRevision = useCallback(() => {
    revisionReporter.current?.("cancelled"); revisionReporter.current = undefined;
    cancelRevisionPolling(); lastRevisionRef.current = null;
    setRevisionPhase({ phase: "idle" });
  }, [cancelRevisionPolling]);
  const pollRevision = useCallback((jobId: string, revisionId: string, opts: RevisionOptions) => {
    const epoch = revisionEpoch.current;
    let attempt = 0;
    let errors = 0;
    const poll = async () => {
      try {
        const status = await getAiJobStatus(jobId);
        if (epoch !== revisionEpoch.current) return;
        const revision = status.revisions?.find((r) => r.id === revisionId);
        if (!revision) throw new Error("수정 기록을 찾지 못했어요.");
        if (revision.state === "failed") {
          if (lastRevisionRef.current) lastRevisionRef.current = { ...lastRevisionRef.current, key: `rev-${crypto.randomUUID()}` };
          appendThread("result", revision.failures[0]?.whatKo ?? "수정에 실패했어요.", undefined, `rev-error-${revision.id}`);
          revisionReporter.current?.("failed");
          setRevisionPhase({ phase: "failed", message: `${revision.failures[0]?.whatKo ?? "수정에 실패했어요."} 사용한 크레딧이 있다면 자동 환불됩니다.`, revision }); return;
        }
        if ((revision.state === "succeeded" || revision.state === "partial") && revision.links?.manifest) {
          setRevisionPhase({ phase: "downloading", revision });
          const controller = new AbortController();
          revisionController.current = controller;
          const current = stagedRef.current;
          const reuse = new Map(opts.reuse);
          if (revisionCache.current?.jobId === jobId) for (const [sha, blob] of revisionCache.current.files) reuse.set(sha, blob);
          if (current?.jobId === jobId) for (const asset of current.manifest.assets) {
            const blob = current.files.get(asset.path);
            if (blob) reuse.set(asset.sha256, blob);
          }
          const result = await downloadAiJobResult(jobId, { since: opts.appliedRevision, reuse, signal: controller.signal });
          if (epoch !== revisionEpoch.current) return;
          if (revision.resultManifestRevision && result.manifest.revision !== revision.resultManifestRevision) throw new Error("이 버전의 이미지 보관본을 찾지 못했어요. 최신 결과로 바뀌지 않았어요.");
          if (!result.changes || result.changes.since !== opts.appliedRevision) throw new Error("변경된 슬롯 정보를 확인하지 못했어요.");
          const cached = new Map(reuse);
          for (const asset of result.manifest.assets) {
            const blob = result.files.get(asset.path);
            if (blob) cached.set(asset.sha256, blob);
          }
          revisionCache.current = { jobId, files: cached };
          appendThread("result", "수정 결과를 준비했어요.", undefined, `rev-result-${revision.id}`);
          revisionReporter.current?.("ready");
          const version = { jobId, revision, manifest: result.manifest, files: result.files, changedSlotIds: result.changes.slotIds, since: result.changes.since, chargedCredits: opts.chargedCredits };
          await revisionSnapshot(`${jobId}:${revision.id}`, version);
          if (epoch !== revisionEpoch.current) return;
          setRevisionPhase({ phase: "staged", staged: version });
          setUnreadReady(!panelOpenRef.current); return;
        }
        errors = 0;
        setRevisionPhase({ phase: "running", revision, chargedCredits: opts.chargedCredits });
        const delay = Math.min(5000, 3000 + Math.floor(++attempt / 3) * 1000) * (document.hidden ? 2 : 1);
        revisionTimer.current = setTimeout(() => { void poll(); }, delay);
      } catch (cause) {
        if (epoch !== revisionEpoch.current) return;
        if ((!(cause instanceof AiEngineClientError) || cause.status >= 500) && errors < 3) {
          revisionTimer.current = setTimeout(() => { void poll(); }, 1000 * 2 ** errors++);
          return;
        }
        if (epoch === revisionEpoch.current) revisionReporter.current?.("failed", classifyAiFailure(cause instanceof AiEngineClientError ? { code: cause.code, status: cause.status } : { network: true }));
        if (epoch === revisionEpoch.current) setRevisionPhase({ phase: "failed", status: cause instanceof AiEngineClientError ? cause.status : undefined, message: cause instanceof Error ? cause.message : "수정 상태를 확인하지 못했어요." });
      }
    };
    void poll();
  }, [appendThread, panelOpenRef, setUnreadReady]);
  const revisionSending = useRef(false);
  const missingBaseJobs = useRef(new Set<string>());
  const sendRevision = useCallback(async (input: AiRevisionInput, opts: RevisionOptions, key: string, isRetry = false): Promise<boolean> => {
    // 불러오는 중에는 AI를 호출하지 않는다(의도하지 않은 크레딧 사용 방지).
    if (revisionSending.current || restoreRef.current?.status === "loading") return false;
    revisionSending.current = true;
    cancelRevisionPolling();
    const epoch = revisionEpoch.current;
    lastRevisionRef.current = { input, opts, key };
    setRevisionPhase({ phase: "asking" });
    setCanRetry(false);
    if (!isRetry && !input.confirmedKinds?.length) appendThread("user", input.instruction);
    try {
      const { jobId, ...body } = input;
      let { response } = await requestAiRevision(jobId, { ...body, baseManifestRevision: missingBaseJobs.current.has(jobId) ? undefined : input.baseManifestRevision ?? opts.appliedRevision, dryRun: !input.confirmedKinds?.length, idempotencyKey: key });
      if (epoch !== revisionEpoch.current) return false;
      if (response.status === "ready" && response.targets.length === 1 && config?.billing && (config.billing.freeRevisionsRemaining ?? 0) > 0) {
        const confirmedKinds = response.targets;
        lastRevisionRef.current = { input: { ...input, confirmedKinds }, opts, key };
        ({ response } = await requestAiRevision(jobId, { ...body, baseManifestRevision: missingBaseJobs.current.has(jobId) ? undefined : input.baseManifestRevision ?? opts.appliedRevision, confirmedKinds, idempotencyKey: key }));
      }
      if (epoch !== revisionEpoch.current) return false;
      appendThread(response.status === "queued" ? "result" : "intent", response.status === "confirm" ? revisionReasonKo(response.reason) : response.status === "ready" ? response.targets.map(k => editableKindLabels[k]).join(", ") + " 바꾸기" : response.status === "queued" ? "수정을 시작했어요." : response.status === "unsupported" ? "AI로 바꿀 수 없는 항목이에요." : response.status === "nothing" ? "바꿀 대상을 찾지 못했어요." : "이미지를 바꾸는 중이에요.", response.status === "queued" ? undefined : { status: response.status, targets: response.status === "confirm" ? response.suggested : response.status === "ready" ? response.targets : [], preserved: "preserved" in response ? response.preserved : [], reason: response.status === "confirm" ? revisionReasonKo(response.reason) : undefined, resolution: "pending" });
      if (response.status !== "queued" && lastRevisionRef.current) lastRevisionRef.current.key = `rev-${crypto.randomUUID()}`;
      if (response.status === "confirm" || response.status === "ready") setRevisionPhase({ phase: "confirm", input, response });
      else if (response.status === "queued") {
        // The app reservation is authoritative; do not infer charges from stale config.
        opts = { ...opts, ...(missingBaseJobs.current.has(jobId) && response.revision.baseManifestRevision > 0 ? { appliedRevision: response.revision.baseManifestRevision } : {}), chargedCredits: response.chargedCredits };
        if (!reportedRevisionIds.current.has(response.revision.id)) {
          reportedRevisionIds.current.add(response.revision.id);
          revisionReporter.current = revisionReporters.current.get(response.revision.id) ?? createRevisionResultReporter();
          revisionReporters.current.set(response.revision.id, revisionReporter.current);
          for (const target of response.revision.targets.length ? response.revision.targets : ["auto" as const]) trackAiInteraction("ai_revision_submitted", { target, platform: platformRef.current, has_references: false, revision_index: opts.appliedRevision + 1 });
        }
        setRevisionPhase({ phase: "running", revision: response.revision, chargedCredits: opts.chargedCredits });
        pollRevision(jobId, response.revision.id, opts);
      } else setRevisionPhase({ phase: "answered", input, response });
      return true;
    } catch (cause) {
      if (cause instanceof AiEngineClientError && cause.code === "BASE_REVISION_NOT_FOUND") {
        missingBaseJobs.current.add(input.jobId);
        setNotice("기준 버전을 찾지 못해 다음 수정은 최신 버전을 기준으로 진행해요.");
      }
      // The paused request was refunded and closed server-side; reusing its key would hit "종료된 요청" (409).
      if (cause instanceof AiEngineClientError && (cause.code === "AI_INTAKE_PAUSED" || cause.status === 409) && lastRevisionRef.current?.key === key) lastRevisionRef.current = { input, opts, key: `rev-${crypto.randomUUID()}` };
      if (epoch === revisionEpoch.current) { const report = revisionReporter.current ?? createRevisionResultReporter(); report("failed", classifyAiFailure(cause instanceof AiEngineClientError ? { code: cause.code, status: cause.status } : { network: true })); }
      if (epoch === revisionEpoch.current) { appendThread("result", cause instanceof Error ? cause.message : "수정 요청에 실패했어요."); setRevisionPhase({ phase: "failed", status: cause instanceof AiEngineClientError ? cause.status : undefined, message: cause instanceof Error ? cause.message : "수정 요청에 실패했어요." }); }
      return false;
    }
    finally { revisionSending.current = false; }
  }, [restoreRef, cancelRevisionPolling, setCanRetry, appendThread, config, pollRevision, platformRef, setNotice]);
  const submitRevision = useCallback((input: AiRevisionInput, opts: RevisionOptions) => sendRevision(input, opts, `rev-${crypto.randomUUID()}`), [sendRevision]);
  const confirmRevision = useCallback((kinds: EditableKind[]) => {
    const last = lastRevisionRef.current;
    return last ? submitRevision({ ...last.input, confirmedKinds: kinds }, last.opts) : Promise.resolve(false);
  }, [submitRevision]);
  const retryRevision = useCallback(() => {
    const last = lastRevisionRef.current;
    return last ? sendRevision(last.input, last.opts, last.key, true) : Promise.resolve(false);
  }, [sendRevision]);
  const resumeRevision = useCallback((jobId: string, revisionId: string, appliedRevision: number, chargedCredits?: number) => {
    revisionReporter.current = revisionReporters.current.get(revisionId) ?? createRevisionResultReporter();
    revisionReporters.current.set(revisionId, revisionReporter.current);
    cancelRevisionPolling(); cancelRestore();
    const epoch = revisionEpoch.current;
    void revisionSnapshot<AiRevisionStaged>(`${jobId}:${revisionId}`).then(async stored => {
      const saved = stored ?? await revisionSnapshot<AiRevisionStaged>(jobId);
      if (epoch !== revisionEpoch.current) return;
      if (saved?.revision.id === revisionId) setRevisionPhase({ phase: "staged", staged: saved });
      else pollRevision(jobId, revisionId, { appliedRevision, chargedCredits });
    });
  }, [cancelRevisionPolling, pollRevision, cancelRestore]);
  const pauseRevisionPolling = useCallback(() => {
    cancelRevisionPolling();
    setRevisionPhase({ phase: "idle" });
    setNotice("상태 확인만 멈췄어요. 수정은 엔진에서 계속돼요.");
  }, [cancelRevisionPolling, setNotice]);


  return { revisionPhase, setRevisionPhase, submitRevision, confirmRevision, retryRevision, cancelRevisionPolling, pauseRevisionPolling, clearRevision, resumeRevision };
}
