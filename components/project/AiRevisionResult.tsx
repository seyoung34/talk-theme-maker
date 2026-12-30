"use client";

import { useEffect, useRef, useState } from "react";
import { AiOverwriteChoices, splitOverwriteRoles } from "./ai/AiOverwriteChoices";
import { trackAiInteraction } from "@/lib/analytics/aiFunnel";
import { assembleEngineRevisionForEditor } from "@/lib/theme/engineResult/applyToEditor";
import type { AiProjectState } from "@/lib/theme/engineResult/aiProject";
import type { RoleDraft } from "@/lib/theme/role/projection";
import type { CanonicalRole } from "@/lib/theme/role/registry";
import type { ThemeDraft } from "@/lib/theme/project/draft";
import type { ThemePlatform } from "@/lib/theme/types";
import type { ThemeTemplateId } from "@/lib/theme/templates";
import type { AiRevisionStaged } from "./hooks/useAiJob";

/** AI 수정 결과를 미리보기에 보여 주고 적용 여부를 고르게 한다. */
export function AiRevisionResult({ staged, current, ai, platform, templateId, onPreview, onApply, onDismiss, applying, analyticsVisible = true }: {
  analyticsVisible?: boolean;
  staged: AiRevisionStaged; current: RoleDraft; ai: AiProjectState; platform: ThemePlatform; templateId: ThemeTemplateId;
  onPreview: (view: ThemeDraft | null) => void; onApply: (overwriteRoles: CanonicalRole[]) => Promise<boolean | void>; onDismiss: () => void; applying: boolean;
}) {
  const refunded = staged.revision.perTarget?.some(t => t.state === "failed" || t.state === "ignored");
  const charge = staged.chargedCredits ?? ai.revisionCharges?.[staged.revision.id];
  const [overwriteColors, setOverwriteColors] = useState(true);
  const [overwriteImages, setOverwriteImages] = useState(false);
  const viewed = useRef<string | undefined>(undefined);
  useEffect(() => { const key = `${staged.jobId}:${staged.manifest.revision}`; if (analyticsVisible && viewed.current !== key) { viewed.current = key; trackAiInteraction("ai_compare_viewed", { kind: "revision" }); } }, [staged, analyticsVisible]);
  // 항상 직접 고친 부분을 지키는 조립을 먼저 해서, 겹치는 요소가 있는지 알아낸다.
  const [assembled, setAssembled] = useState<{ key: unknown[]; result: Awaited<ReturnType<typeof assembleEngineRevisionForEditor>>; kept: CanonicalRole[] } | null>(null);
  const key = [staged, current, ai, platform, templateId, overwriteColors, overwriteImages];
  const fresh = assembled && assembled.key.every((value, i) => value === key[i]) ? assembled : null;
  const result = fresh?.result;
  useEffect(() => {
    let active = true;
    void (async () => {
      const assemble = (overwriteRoles: CanonicalRole[]) => assembleEngineRevisionForEditor(staged.manifest, staged.files, { current, ai, activePlatform: platform, templateId, changedSlotIds: staged.changedSlotIds, overwriteRoles });
      const keeping = await assemble([]);
      const kept = keeping.ok ? keeping.keptUserRoles : [];
      const groups = splitOverwriteRoles(kept, platform);
      const overwrite = [...(overwriteColors ? groups.colors : []), ...(overwriteImages ? groups.images : [])];
      const result = overwrite.length ? await assemble(overwrite) : keeping;
      if (active) setAssembled({ key: [staged, current, ai, platform, templateId, overwriteColors, overwriteImages], result, kept });
    })();
    return () => { active = false; };
  }, [staged, current, ai, platform, templateId, overwriteColors, overwriteImages]);
  useEffect(() => { onPreview(result?.ok ? result.platformView : null); return () => onPreview(null); }, [result, onPreview]);
  const kept = assembled && assembled.key.slice(0, 5).every((value, i) => value === key[i]) ? assembled.kept : [];
  const groups = splitOverwriteRoles(kept, platform);
  return <section aria-label="AI 수정 결과" className="grid min-w-0 gap-2 break-words border-t border-tt-line pt-3 text-xs">
    <strong className="text-sm">수정 결과를 미리보기에서 확인해 주세요</strong>
    <p role="status" className="text-tt-ink-muted">{refunded ? "자동 전액 환불 · 무료 수정 횟수 복구" : charge === 0 ? "무료 수정 1회 사용" : charge != null ? `${charge}크레딧 사용` : "이번 수정의 사용 내역은 크레딧 내역에서 확인해 주세요."}</p>
    {staged.revision.state === "partial" && <p>일부 요소만 새 버전이에요.</p>}
    {staged.revision.noticesKo.map((n, i) => <p key={i}>{n}</p>)}
    {staged.revision.failures.map((f, i) => <p key={i}>{f.whatKo}</p>)}
    {result && !result.ok && <p role="alert">수정 결과를 준비하지 못했어요. 잠시 후 다시 시도해 주세요.</p>}
    {result?.ok && result.summary.bubbleFallback && <p>말풍선을 합성하지 못해 지금 말풍선을 유지해요.</p>}
    <AiOverwriteChoices roles={kept} platform={platform} overwriteColors={overwriteColors} setOverwriteColors={setOverwriteColors} overwriteImages={overwriteImages} setOverwriteImages={setOverwriteImages} />
    <div className="flex flex-wrap gap-2">
      <button type="button" className="min-h-11 flex-1 rounded-full bg-tt-ink px-4 font-bold text-tt-surface disabled:opacity-45" disabled={applying || !result?.ok} onClick={async () => {
        if (!result?.ok) return;
        const overwrite = [...(overwriteColors ? groups.colors : []), ...(overwriteImages ? groups.images : [])];
        if (await onApply(overwrite)) trackAiInteraction("ai_compare_applied", { kind: "revision", applied_roles_count: result.appliedRoles.length, overwrite_count: overwrite.length });
      }}>{result ? "적용" : "결과 준비 중"}</button>
      <button type="button" className="min-h-11 flex-1 rounded-full border border-tt-line-strong px-4 font-semibold disabled:opacity-45" disabled={applying} onClick={() => { trackAiInteraction("ai_compare_dismissed", { kind: "revision" }); onDismiss(); }}>적용 안 함</button>
    </div>
    <p className="text-tt-ink-muted">적용하지 않아도 마지막 수정 결과는 나중에 다시 볼 수 있어요.</p>
  </section>;
}
