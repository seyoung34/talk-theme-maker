"use client";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useState } from "react";
import AiUsageDashboard from "./AiUsageDashboard";
import {
  aiJobFilters,
  aiSettingNumbers,
  type AiSettings,
  type AiJobRow,
} from "@/lib/admin/aiContracts";

// 조립·프리뷰 코드는 무겁다. 결과를 열 때만 받는다.
const AiResultModal = dynamic(() => import("./AiResultModal"), { ssr: false });

const input =
  "min-h-11 rounded-lg border border-[var(--color-outline-variant)] bg-white px-3 text-sm disabled:opacity-50";
const section =
  "rounded-2xl border border-[var(--color-outline-variant)] bg-white p-5 space-y-4";
const labels: Record<(typeof aiSettingNumbers)[number], string> = {
  per_user_active: "사용자별 동시 작업",
  per_user_daily: "사용자별 일일 요청",
  global_active: "전체 동시 작업",
  global_daily: "전체 일일 요청",
  generate_cost: "생성 크레딧",
  revision_cost: "수정 크레딧",
  free_revisions_per_job: "무료 수정 횟수",
  daily_cost_usd: "일일 관측 비용 상한 (USD)",
};
async function api(path: string, init?: RequestInit) {
  const response = await fetch(`/api/admin/ai/${path}`, {
    cache: "no-store",
    ...init,
  });
  const body = await response.json();
  if (!response.ok) throw new Error(body.error ?? "요청에 실패했습니다.");
  return body;
}
export default function AiOperationsConsole() {
  const [settings, setSettings] = useState<AiSettings | null>(null);
  const [expected, setExpected] = useState<AiSettings | null>(null);
  const [jobs, setJobs] = useState<AiJobRow[] | null>(null);
  const [filter, setFilter] = useState("all");
  const [q, setQ] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [target, setTarget] = useState<AiJobRow | null>(null);
  const [confirmation, setConfirmation] = useState("");
  const [checked, setChecked] = useState(false);
  const [viewing, setViewing] = useState<AiJobRow | null>(null);
  const loadSettings = useCallback(async () => {
    const body = await api("settings");
    setSettings(body.settings);
    setExpected(body.settings);
  }, []);
  useEffect(() => {
    void Promise.all([
      loadSettings(),
      api("jobs").then((b) => setJobs(b.jobs)),
    ]).catch((e) => setMessage(e.message));
  }, [loadSettings]);
  async function run(action: () => Promise<void>) {
    setBusy(true);
    setMessage("");
    try {
      await action();
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "요청에 실패했습니다.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function loadJobs() {
    const body = await api(
      `jobs?status=${encodeURIComponent(filter)}&q=${encodeURIComponent(q)}`,
    );
    setJobs(body.jobs);
  }
  return (
    <div className="min-w-0 space-y-4 text-[var(--color-on-surface)]">
      <AiUsageDashboard
        cap={expected?.daily_cost_usd}
        control={
          <button
            role="switch"
            aria-label="AI 접수"
            aria-checked={!!expected?.enabled}
            className="flex items-center gap-2 rounded-full border border-neutral-300 px-3 py-2 font-semibold disabled:opacity-50"
            disabled={!expected || busy}
            onClick={() =>
              expected &&
              run(async () => {
                const body = await api("settings", {
                  method: "PATCH",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    expected,
                    settings: { ...expected, enabled: !expected.enabled },
                  }),
                });
                setExpected(body.settings);
                setSettings(
                  (current) =>
                    current && { ...current, enabled: body.settings.enabled },
                );
                setMessage(
                  body.settings.enabled
                    ? "새 접수를 재개했습니다."
                    : "새 접수를 중단했습니다. 진행 중인 작업은 계속됩니다.",
                );
              })
            }
          >
            <span
              className={
                expected?.enabled
                  ? "rounded-full bg-black p-1 pl-4"
                  : "rounded-full bg-neutral-400 p-1 pr-4"
              }
            >
              <span className="block size-3 rounded-full bg-white" />
            </span>
            {!expected
              ? "접수 상태 확인 중"
              : expected.enabled
                ? "AI 접수 중단"
                : "AI 접수 재개"}
          </button>
        }
      />
      <p role="status" aria-live="polite" className="text-sm empty:hidden">
        {message}
      </p>
      <details className={section}>
        <summary className="cursor-pointer font-semibold">고급 설정</summary>
        <p className="text-sm text-[var(--color-on-surface-variant)]">
          킬 스위치는 새 생성·수정 접수를 막습니다. 진행 중인 엔진 작업은
          계속됩니다. 일일 기준은 한국 시간이며 비용 상한은 관측된 비용
          기준입니다. 진행 중·미집계 비용은 포함하지 않습니다.
        </p>
        {!settings ? (
          <button
            className={input}
            onClick={() => run(loadSettings)}
            disabled={busy}
          >
            설정 다시 불러오기
          </button>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void run(async () => {
                const body = await api("settings", {
                  method: "PATCH",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    settings: {
                      ...settings,
                      allowlist: settings.allowlist
                        .map((id) => id.trim())
                        .filter(Boolean),
                    },
                    expected,
                  }),
                });
                setSettings(body.settings);
                setExpected(body.settings);
                setMessage("설정을 저장했습니다.");
              });
            }}
            className="space-y-4"
          >
            <label className="flex min-h-11 items-center gap-3">
              <input
                type="checkbox"
                checked={settings.allowlist_enabled}
                disabled={busy}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    allowlist_enabled: e.target.checked,
                  })
                }
              />
              초대 목록 제한 (관리자는 허용)
            </label>
            <label className="grid gap-2 text-sm">
              초대 사용자 UUID (한 줄에 하나)
              <textarea
                className={`${input} min-h-24 py-2`}
                disabled={busy}
                value={settings.allowlist.join("\n")}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    allowlist: e.target.value.split("\n"),
                  })
                }
              />
            </label>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {aiSettingNumbers.map((key) => (
                <label key={key} className="grid gap-2 text-sm">
                  {labels[key]}
                  <input
                    type="number"
                    min="0"
                    max="1000000"
                    step={key === "daily_cost_usd" ? "0.01" : "1"}
                    className={input}
                    value={settings[key]}
                    disabled={busy}
                    required
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        [key]: Number(e.target.value),
                      })
                    }
                  />
                </label>
              ))}
            </div>
            <div className="flex gap-3">
              <button
                className={`${input} bg-neutral-900 text-white`}
                disabled={busy}
              >
                변경 저장
              </button>
              <button
                type="button"
                className={input}
                disabled={busy}
                onClick={() => run(loadSettings)}
              >
                저장된 설정 다시 읽기
              </button>
            </div>
          </form>
        )}
      </details>
      <details className={section} open>
        <summary className="cursor-pointer font-semibold">
          AI 작업 목록
        </summary>
        <form
          className="flex flex-wrap gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            void run(loadJobs);
          }}
        >
          <label className="grid gap-1 text-sm">
            상태
            <select
              className={input}
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            >
              {aiJobFilters.map((f) => (
                <option key={f}>{f}</option>
              ))}
            </select>
          </label>
          <label className="grid flex-1 gap-1 text-sm">
            작업 ID / 엔진 ID / ownerRef / user_id
            <input
              className={input}
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </label>
          <button disabled={busy} className={`${input} self-end`}>
            조회
          </button>
        </form>
        <p className="text-sm">
          최신 100건 · ownerRef는 user_id와 같습니다. 정산·환불된 원본 작업만
          삭제할 수 있으며 수정 작업도 함께 정리됩니다. 과금 원장은 보존됩니다.
        </p>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr>
                {[
                  "제목 / 컨셉",
                  "작업 / 엔진 ID",
                  "소유자",
                  "상태 / 오류",
                  "비용 (USD)",
                  "생성 시각",
                  "결과",
                  "정리",
                ].map((h) => (
                  <th className="p-3 font-medium" key={h}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {jobs?.map((job) => (
                <tr
                  key={job.id}
                  className="border-t border-[var(--color-outline-variant)]"
                >
                  <td className="max-w-64 p-3"><strong>{job.title_ko || "제목 없음"}</strong><p className="break-words text-xs">{job.concept_summary || "컨셉 기록 없음"}</p></td>
                  <td className="p-3 font-mono text-xs">
                    {job.id}
                    <br />
                    {job.engine_job_id ?? "—"}
                  </td>
                  <td className="p-3 font-mono text-xs">{job.user_id}</td>
                  <td className="p-3">
                    {job.status}
                    <br />
                    {job.error_code}
                  </td>
                  <td className="p-3">{job.cost_usd ?? "미집계"}</td>
                  <td className="p-3 whitespace-nowrap">
                    {new Date(job.created_at).toLocaleString("ko-KR")}
                  </td>
                  <td className="p-3 whitespace-nowrap">
                    <button
                      className={input}
                      disabled={!job.result_available}
                      onClick={() => setViewing(job)}
                    >
                      결과 보기
                    </button>
                    {job.no_export_after && (
                      <span className="mt-1 block text-xs text-[var(--color-on-surface-variant)]">
                        이후 다운로드 없음(추정)
                      </span>
                    )}
                  </td>
                  <td className="p-3">
                    {job.cleanup_state ?? "미정리"}
                    <button
                      className={`${input} ml-2`}
                      disabled={
                        busy ||
                        job.kind !== "generate" ||
                        !["settled", "refunded"].includes(job.status) ||
                        ["deleted"].includes(job.cleanup_state ?? "")
                      }
                      onClick={() => {
                        setTarget(job);
                        setConfirmation("");
                        setChecked(false);
                      }}
                    >
                      삭제 검토
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {jobs === null ? (
          <p className="py-4 text-sm">
            작업을 아직 불러오지 못했습니다. 조회를 눌러 다시 시도해 주세요.
          </p>
        ) : (
          jobs.length === 0 && (
            <p className="py-4 text-sm">표시할 작업이 없습니다.</p>
          )
        )}
        {viewing && (
          <AiResultModal
            key={viewing.id}
            job={viewing}
            close={() => setViewing(null)}
          />
        )}
        {target && (
          <section
            className="space-y-4 rounded-xl border border-red-300 p-4 text-red-900"
            aria-label="삭제 확인"
          >
            <h2 className="text-lg font-semibold">엔진 데이터 영구 삭제</h2>
            <p className="break-all text-sm">
              소유자 {target.user_id}의 작업 {target.id} 및 수정 작업 결과를
              삭제합니다.
            </p>
            <label className="grid gap-2 text-sm">
              작업 ID를 입력해 주세요
              <input
                className={input}
                value={confirmation}
                disabled={busy}
                onChange={(e) => setConfirmation(e.target.value)}
              />
            </label>
            <label className="flex min-h-11 items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={checked}
                disabled={busy}
                onChange={(e) => setChecked(e.target.checked)}
              />
              소유자와 삭제 범위를 확인했으며 복구할 수 없음을 이해합니다.
            </label>
            <div className="flex gap-3">
              <button
                className={input}
                disabled={busy || !checked || confirmation !== target.id}
                onClick={() =>
                  run(async () => {
                    await api(`jobs/${target.id}`, {
                      method: "DELETE",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({
                        confirmed: true,
                        confirmJobId: confirmation,
                        confirmOwnerRef: target.user_id,
                      }),
                    });
                    setTarget(null);
                    await loadJobs();
                    setMessage("엔진 데이터 삭제를 확인했습니다.");
                  })
                }
              >
                영구 삭제
              </button>
              <button
                className={input}
                disabled={busy}
                onClick={() => setTarget(null)}
              >
                취소
              </button>
            </div>
          </section>
        )}
      </details>
    </div>
  );
}
