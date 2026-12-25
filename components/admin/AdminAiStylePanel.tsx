"use client";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import * as Tabs from "@radix-ui/react-tabs";
import { AlertCircle, Download, History, LoaderCircle, Save, Upload } from "lucide-react";
import { exportStyleFile, importStyleFile, parseStyleDefinition, styleLimits, tabSheetKeys, type StyleDefinition, type StyleIssue, type StylePreview, type StyleTabSheet, type StyleVersion } from "@/lib/admin/aiStyles";

type Draft = { planDirection: string; fixedSentence: string; ownWords: string; tabSheet: StyleTabSheet | null; squareBubbles: boolean; pixelBlocks: boolean };
type Props = {
  card: { id: string; title: string; styleId: string; styleVersion: number | null; isPublic: boolean; promptKo: string };
  /** Reloads the card list after the card's version or the latest version changed. */
  onChanged: () => Promise<void>;
  onDirtyChange: (dirty: boolean) => void;
};
class RequestError extends Error {
  constructor(message: string, readonly status: number, readonly issues: StyleIssue[]) { super(message); }
}

const button = "inline-flex h-10 items-center gap-1.5 rounded-xl border border-tt-line bg-tt-surface px-3.5 text-sm font-bold text-tt-ink-soft transition hover:bg-tt-surface-quiet disabled:cursor-not-allowed disabled:opacity-50";
const primary = "inline-flex h-10 items-center gap-1.5 rounded-xl bg-tt-ink px-4 text-sm font-extrabold text-tt-surface transition hover:bg-tt-ink-soft disabled:cursor-not-allowed disabled:opacity-50";
const field = "w-full rounded-xl border border-tt-line bg-tt-surface px-3 py-2.5 text-sm leading-6 text-tt-ink outline-none focus-visible:border-tt-focus-ring disabled:opacity-60";
const chip = "rounded-full border border-tt-line bg-tt-surface-faint px-2.5 py-1 text-xs font-bold text-tt-ink-soft";
const darkChip = "rounded-full bg-tt-ink px-2.5 py-1 text-xs font-bold text-tt-surface";
const emptySheet: StyleTabSheet = { subject: "", scenes: "", states: "", drawing: "" };
const sheetLabels: Record<keyof StyleTabSheet, [string, string]> = {
  subject: ["무엇을 그리는지", "“아이콘 10개”의 ‘무엇’에 해당하는 말"],
  scenes: ["장면 규칙", "장면 목록 뒤에 붙습니다"],
  states: ["선택·미선택 구분", "두 상태를 다르게 그리는 규칙"],
  drawing: ["작은 그림에서 그리는 법", "아이콘 크기에서도 그림체를 지키는 규칙"],
};

function toDraft(definition?: StyleDefinition): Draft {
  return {
    planDirection: definition?.planDirection ?? "", fixedSentence: definition?.fixedSentence ?? "", ownWords: definition?.ownWords.join("\n") ?? "",
    tabSheet: definition?.tabSheet ? { ...definition.tabSheet } : null, squareBubbles: definition?.squareBubbles ?? false, pixelBlocks: definition?.pixelBlocks ?? false,
  };
}
function toDefinition(draft: Draft): StyleDefinition {
  return {
    planDirection: draft.planDirection, ownWords: draft.ownWords.split("\n").map(word => word.trim()).filter(Boolean),
    ...(draft.fixedSentence.trim() ? { fixedSentence: draft.fixedSentence } : {}),
    ...(draft.tabSheet ? { tabSheet: draft.tabSheet } : {}),
    ...(draft.squareBubbles ? { squareBubbles: true } : {}), ...(draft.pixelBlocks ? { pixelBlocks: true } : {}),
  };
}
async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { cache: "no-store", ...init });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new RequestError(data.error || "요청을 처리하지 못했습니다.", response.status, Array.isArray(data.issues) ? data.issues : []);
  return data;
}
const send = (method: string, body: unknown): RequestInit => ({ method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

export default function AdminAiStylePanel({ card, onChanged, onDirtyChange }: Props) {
  const { styleId, styleVersion } = card;
  const url = `/api/admin/ai-styles/${encodeURIComponent(styleId)}`;
  const [tab, setTab] = useState("text");
  const [versions, setVersions] = useState<StyleVersion[] | null>(null);
  const [viewing, setViewing] = useState(0);
  const [draft, setDraft] = useState<Draft>(() => toDraft());
  const [note, setNote] = useState("");
  const [concept, setConcept] = useState(card.promptKo);
  const [preview, setPreview] = useState<{ result: StylePreview; key: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [issues, setIssues] = useState<StyleIssue[]>([]);
  const fileInput = useRef<HTMLInputElement>(null);

  const latest = versions?.[0]?.version ?? 0;
  const base = versions?.find(item => item.version === viewing);
  const draftKey = JSON.stringify(draft);
  const dirty = useMemo(() => versions !== null && draftKey !== JSON.stringify(toDraft(base?.definition)), [base, draftKey, versions]);
  useEffect(() => { onDirtyChange(dirty); }, [dirty, onDirtyChange]);
  useEffect(() => () => onDirtyChange(false), [onDirtyChange]);

  const show = (item?: StyleVersion) => { setViewing(item?.version ?? 0); setDraft(toDraft(item?.definition)); setNote(""); setIssues([]); };
  const fetchVersions = useCallback(async () => {
    const list = (await request<{ versions: StyleVersion[] }>(url)).versions;
    setVersions(list);
    return list;
  }, [url]);
  const run = async (action: () => Promise<void>) => {
    setBusy(true); setError(""); setMessage(""); setIssues([]);
    try { await action(); }
    catch (cause) {
      setError(cause instanceof Error ? cause.message : "요청을 처리하지 못했습니다.");
      if (cause instanceof RequestError) {
        setIssues(cause.issues);
        // Someone else saved first: refresh the history but keep what is being written.
        if (cause.status === 409) await fetchVersions().catch(() => undefined);
      }
    } finally { setBusy(false); }
  };
  useEffect(() => {
    let active = true;
    void request<{ versions: StyleVersion[] }>(url).then(result => {
      if (!active) return;
      setVersions(result.versions); setViewing(result.versions[0]?.version ?? 0); setDraft(toDraft(result.versions[0]?.definition));
    }).catch(cause => { if (active) setError(cause instanceof Error ? cause.message : "그림체 문구를 불러오지 못했습니다."); });
    return () => { active = false; };
  }, [url]);

  /** Checks the draft in the browser; returns null after showing what is wrong. */
  const checked = () => {
    const parsed = parseStyleDefinition(toDefinition(draft));
    if (parsed.ok) return parsed.definition;
    setIssues(parsed.issues); setMessage(""); setError("그림체 문구를 확인해 주세요."); setTab("text");
    return null;
  };
  const save = () => {
    const definition = checked();
    if (definition) void run(async () => {
      const saved = await request<{ version: number }>(`${url}/versions`, send("POST", { baseVersion: latest, definition, note }));
      const list = await fetchVersions();
      show(list.find(item => item.version === saved.version) ?? list[0]);
      setMessage(`${saved.version}번 버전을 저장했습니다. 아직 적용되지 않았으며, 버전 이력에서 공개할 수 있습니다.`);
      await onChanged();
    });
  };
  const assign = (version: number, back: boolean) => {
    const effect = card.isPublic ? "다음 생성부터 바로 적용됩니다." : "카드는 계속 비공개입니다.";
    if (!window.confirm(`‘${card.title}’에 ${version}번 버전을 ${back ? "되돌려 적용" : "공개"}할까요? ${effect}`)) return;
    void run(async () => {
      await request(`/api/admin/ai-templates/${card.id}`, send("PATCH", { styleVersion: version, expected: { styleTemplateId: styleId, styleVersion, isPublic: card.isPublic } }));
      setMessage(`${version}번 버전${back ? "으로 되돌렸습니다." : "을 공개했습니다."} ${effect}`);
      await onChanged();
    });
  };
  const view = (item: StyleVersion) => {
    if (dirty && !window.confirm("저장하지 않은 수정이 사라집니다. 이 버전을 열까요?")) return;
    show(item); setError(""); setMessage(""); setTab("text");
  };
  const importFile = (file: File) => void run(async () => {
    if (file.size > 131072) throw new Error("파일이 너무 큽니다.");
    const definition = importStyleFile(await file.text(), styleId);
    if (dirty && !window.confirm("저장하지 않은 수정이 사라집니다. 파일 내용으로 바꿀까요?")) return;
    setDraft(toDraft(definition)); setTab("text");
    setMessage("파일을 불러왔습니다. 확인한 뒤 새 버전으로 저장해 주세요.");
  });
  const exportFile = () => {
    if (!base) return;
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([exportStyleFile(styleId, base.definition)], { type: "application/json" }));
    link.download = `${styleId}-v${base.version}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  };
  const loadPreview = () => {
    const definition = checked();
    if (definition) void run(async () => {
      const result = await request<StylePreview>("/api/admin/ai-styles/preview", send("POST", { id: styleId, definition, concept }));
      setPreview({ result, key: draftKey + concept });
    });
  };

  const issueFor = (path: string) => issues.filter(issue => issue.path === path || issue.path.startsWith(`${path}[`) || issue.path.startsWith(`${path}.`)).map(issue => issue.message).join(" ");
  const generalIssues = issues.filter(issue => !issue.path);
  const set = (change: Partial<Draft>) => setDraft(current => ({ ...current, ...change }));
  const wordCount = draft.ownWords.split("\n").filter(word => word.trim()).length;

  return <section aria-label="그림체 문구" className="mb-6 grid gap-5 rounded-2xl border border-tt-line bg-tt-surface p-5">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <h2 className="text-lg font-extrabold">그림체 문구</h2>
        <p className="mt-1 text-sm text-tt-ink-muted">{card.title} · {styleId} · 관리자에게만 보이는 문구입니다.</p>
        {versions ? <div className="mt-3 flex flex-wrap gap-2">
          <span className={styleVersion ? darkChip : chip}>{styleVersion ? `${card.isPublic ? "공개 중" : "공개 대기"} · 버전 ${styleVersion}` : "공개된 버전 없음"}</span>
          {latest > (styleVersion ?? 0) ? <span className={chip}>미공개 수정 있음 · 버전 {latest}</span> : null}
          {dirty ? <span className={chip}>저장하지 않은 수정</span> : null}
        </div> : null}
      </div>
      <div className="flex flex-wrap gap-2">
        <input ref={fileInput} type="file" accept="application/json,.json" aria-label="그림체 JSON 파일" className="sr-only" tabIndex={-1} onChange={event => { const file = event.target.files?.[0]; event.target.value = ""; if (file) importFile(file); }} />
        <button type="button" className={button} disabled={busy || !versions} onClick={() => fileInput.current?.click()}><Upload size={15} aria-hidden="true" />JSON 가져오기</button>
        <button type="button" className={button} disabled={!base} onClick={exportFile} title={base ? `저장된 ${base.version}번 버전을 내보냅니다` : undefined}><Download size={15} aria-hidden="true" />JSON 내보내기</button>
      </div>
    </div>

    {error ? <div role="alert" className="flex gap-2 rounded-xl border border-tt-line px-3 py-2.5 text-sm font-bold text-red-600"><AlertCircle size={16} className="mt-0.5 shrink-0" aria-hidden="true" /><span>{[error, ...generalIssues.map(issue => issue.message)].join(" ")}</span></div> : null}
    {message ? <p role="status" className="rounded-xl bg-tt-surface-quiet px-3 py-2.5 text-sm font-bold">{message}</p> : null}

    {!versions ? (error ? null : <p role="status" className="py-8 text-center text-sm text-tt-ink-muted">그림체 문구를 불러오는 중…</p>) : <Tabs.Root value={tab} onValueChange={setTab}>
      <Tabs.List aria-label="그림체 문구 보기" className="flex gap-1 overflow-x-auto border-b border-tt-line">
        {[["text", "문구 보기·수정"], ["history", "버전 이력"], ["preview", "최종 지시문"]].map(([value, label]) => <Tabs.Trigger key={value} value={value} className="-mb-px shrink-0 border-b-2 border-transparent px-3 py-2.5 text-sm font-bold text-tt-ink-muted transition hover:text-tt-ink data-[state=active]:border-tt-ink data-[state=active]:text-tt-ink">{label}</Tabs.Trigger>)}
      </Tabs.List>

      <Tabs.Content value="text" className="grid gap-5 pt-5">
        <p className="text-sm text-tt-ink-muted">{base ? `${base.version}번 버전을 보고 있습니다.` : "아직 저장된 버전이 없습니다."} 저장하면 새 버전이 되고, 공개 중인 버전은 그대로입니다. 문구는 영어로, 줄바꿈 없이 써 주세요.</p>
        <TextField label="그림체 설명" hint="테마를 기획하는 모델에 전달됩니다." value={draft.planDirection} max={styleLimits.planDirection} rows={9} issue={issueFor("planDirection")} disabled={busy} onChange={planDirection => set({ planDirection })} />
        <TextField label="고정 문장 (선택)" hint="모든 이미지 지시문에 글자 그대로 들어갑니다. 350자 이하를 권장합니다." value={draft.fixedSentence} max={styleLimits.fixedSentence} rows={4} issue={issueFor("fixedSentence")} disabled={busy} onChange={fixedSentence => set({ fixedSentence })} />
        <Labeled label="이 그림체를 가리키는 단어" hint="한 줄에 하나씩, 한국어와 영어를 함께 넣어 주세요. 카드 문장에 나오는 그림체 표현은 꼭 넣어야 합니다." count={`${wordCount} / ${styleLimits.ownWords}개`} over={wordCount > styleLimits.ownWords} issue={issueFor("ownWords")}>
          {props => <textarea {...props} rows={5} value={draft.ownWords} disabled={busy} onChange={event => set({ ownWords: event.target.value })} className={field} />}
        </Labeled>
        <fieldset className="grid gap-3 rounded-xl border border-tt-line p-4">
          <legend className="px-1 text-sm font-extrabold">그리기 설정</legend>
          <Check label="네모 말풍선" checked={draft.squareBubbles} disabled={busy} onChange={squareBubbles => set({ squareBubbles })} />
          <Check label="채팅 배경을 픽셀 칸으로 그리기" checked={draft.pixelBlocks} disabled={busy} onChange={pixelBlocks => set({ pixelBlocks })} />
          <Check label="탭 아이콘 전용 문구 쓰기" checked={!!draft.tabSheet} disabled={busy} onChange={on => set({ tabSheet: on ? { ...(base?.definition.tabSheet ?? emptySheet) } : null })} />
          {draft.tabSheet ? <div className="mt-2 grid gap-4 border-t border-tt-line pt-4">{tabSheetKeys.map(key => <TextField key={key} label={sheetLabels[key][0]} hint={sheetLabels[key][1]} value={draft.tabSheet![key]} max={styleLimits[key]} rows={key === "subject" ? 1 : 4} issue={issueFor(`tabSheet.${key}`)} disabled={busy} onChange={value => set({ tabSheet: { ...draft.tabSheet!, [key]: value } })} />)}</div> : null}
        </fieldset>
        <div className="flex flex-wrap items-end gap-3">
          <label className="min-w-0 flex-1 basis-60 text-sm font-extrabold">변경 메모 (선택)<input value={note} maxLength={styleLimits.note} disabled={busy} onChange={event => setNote(event.target.value)} placeholder="무엇을 바꿨는지 적어 두면 되돌릴 때 찾기 쉽습니다" className={`${field} mt-1.5 font-normal`} /></label>
          <button type="button" className={`${primary} h-11`} disabled={busy || !dirty} onClick={save}>{busy ? <LoaderCircle size={15} className="animate-spin" aria-hidden="true" /> : <Save size={15} aria-hidden="true" />}새 버전으로 저장</button>
        </div>
      </Tabs.Content>

      <Tabs.Content value="history" className="grid gap-4 pt-5">
        <p className="text-sm text-tt-ink-muted">저장한 버전은 바뀌거나 지워지지 않습니다. 언제든 이전 버전으로 되돌릴 수 있습니다.</p>
        {versions.length === 0 ? <p className="rounded-xl border border-tt-line p-8 text-center text-sm">아직 저장된 버전이 없습니다.</p> : <ol className="divide-y divide-tt-line rounded-xl border border-tt-line">{versions.map(item => {
          const current = item.version === styleVersion;
          const back = item.version < (styleVersion ?? 0);
          return <li key={item.version} className="flex flex-wrap items-center gap-3 px-4 py-3.5">
            <div className="min-w-0 flex-1 basis-56">
              <p className="flex flex-wrap items-center gap-2"><strong>버전 {item.version}</strong>{current ? <span className={darkChip}>{card.isPublic ? "공개 중" : "공개 대기"}</span> : null}{item.version === latest && latest > (styleVersion ?? 0) ? <span className={chip}>미공개 수정</span> : null}</p>
              <p className="mt-1 break-words text-sm text-tt-ink-muted"><time dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleString("ko-KR", { dateStyle: "medium", timeStyle: "short" })}</time>{item.note ? ` · ${item.note}` : ""}</p>
            </div>
            <button type="button" className={button} disabled={busy} aria-label={`버전 ${item.version} 문구 보기`} onClick={() => view(item)}>문구 보기</button>
            {current ? null : <button type="button" className={back ? button : primary} disabled={busy} aria-label={back ? `${item.version}번 버전으로 되돌리기` : `버전 ${item.version} 공개`} onClick={() => assign(item.version, back)}>{back ? <><History size={15} aria-hidden="true" />이 버전으로 되돌리기</> : "이 버전 공개"}</button>}
          </li>;
        })}</ol>}
      </Tabs.Content>

      <Tabs.Content value="preview" className="grid gap-5 pt-5">
        <p className="text-sm text-tt-ink-muted">{dirty ? "저장하지 않은 수정까지 포함해" : base ? `${base.version}번 버전으로` : "지금 문구로"} 모델에 보낼 지시문을 조립합니다. 이미지를 만들지 않으며 비용이 들지 않습니다.</p>
        <Labeled label="예시 문장" count={`${concept.length} / 500자`} over={concept.length > 500} issue="">
          {props => <textarea {...props} rows={2} maxLength={500} value={concept} disabled={busy} onChange={event => setConcept(event.target.value)} className={field} />}
        </Labeled>
        <div><button type="button" className={primary} disabled={busy || !concept.trim()} onClick={loadPreview}>{busy ? <LoaderCircle size={15} className="animate-spin" aria-hidden="true" /> : null}최종 지시문 보기</button></div>
        {preview ? <>
          {preview.key !== draftKey + concept ? <p className="rounded-xl bg-tt-surface-quiet px-3 py-2.5 text-sm font-bold">문구나 예시 문장이 바뀌었습니다. 다시 불러와 주세요.</p> : null}
          <PromptGroup title="기획 모델" badge="실제와 같음" description="사진 없는 밝은 테마를 만들 때 이대로 전달됩니다." items={[["지시문", preview.result.planner.instructions], ["입력", preview.result.planner.input]]} />
          <PromptGroup title="이미지 모델" badge="예시" description="실제 생성에서는 기획 모델이 쓴 문장, 캐릭터, 장면에 따라 달라집니다." items={[["공통 그림체 줄", preview.result.images.commonStyleLine], ["탭 아이콘", preview.result.images.tabIcons]]} />
        </> : null}
      </Tabs.Content>
    </Tabs.Root>}
  </section>;
}

type ControlProps = { "aria-label": string; "aria-invalid": boolean };
function Labeled({ label, hint, count, over, issue, children }: { label: string; hint?: string; count: string; over: boolean; issue: string; children: (props: ControlProps) => ReactNode }) {
  return <div className="grid gap-1.5">
    <div className="flex flex-wrap items-baseline justify-between gap-x-3"><span className="text-sm font-extrabold">{label}</span><span className={`text-xs tabular-nums ${over ? "font-bold text-red-600" : "text-tt-ink-muted"}`}>{count}</span></div>
    {hint ? <p className="text-xs leading-5 text-tt-ink-muted">{hint}</p> : null}
    {children({ "aria-label": label, "aria-invalid": !!issue })}
    {issue ? <p className="text-xs font-bold text-red-600">{issue}</p> : null}
  </div>;
}
function TextField({ label, hint, value, max, rows, issue, disabled, onChange }: { label: string; hint: string; value: string; max: number; rows: number; issue: string; disabled: boolean; onChange: (value: string) => void }) {
  return <Labeled label={label} hint={hint} count={`${value.length.toLocaleString("ko-KR")} / ${max.toLocaleString("ko-KR")}자`} over={value.length > max} issue={issue}>
    {props => <textarea {...props} rows={rows} value={value} disabled={disabled} spellCheck={false} onChange={event => onChange(event.target.value)} className={field} />}
  </Labeled>;
}
function Check({ label, checked, disabled, onChange }: { label: string; checked: boolean; disabled: boolean; onChange: (checked: boolean) => void }) {
  return <label className="flex items-center gap-2.5 text-sm font-semibold"><input type="checkbox" className="size-4 accent-tt-ink" checked={checked} disabled={disabled} onChange={event => onChange(event.target.checked)} />{label}</label>;
}
function PromptGroup({ title, badge, description, items }: { title: string; badge: string; description: string; items: [string, string][] }) {
  return <section aria-label={title} className="grid gap-3 rounded-xl border border-tt-line p-4">
    <div><h3 className="flex items-center gap-2 font-extrabold">{title}<span className={chip}>{badge}</span></h3><p className="mt-1 text-xs text-tt-ink-muted">{description}</p></div>
    {items.map(([label, text]) => <div key={label} className="min-w-0"><h4 className="mb-1.5 text-sm font-bold">{label}</h4><pre tabIndex={0} aria-label={`${title} ${label}`} className="max-h-72 overflow-auto whitespace-pre-wrap break-words rounded-xl bg-tt-surface-quiet p-3 font-mono text-xs leading-5">{text}</pre></div>)}
  </section>;
}
