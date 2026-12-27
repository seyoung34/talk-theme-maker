"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import AdminPageHeader, { adminPageClassName, adminPageNarrowClassName } from "./shell/AdminPageHeader";
import AdminAiStylePanel from "./AdminAiStylePanel";
import { useAdminNavigationGuard } from "./shell/AdminNavigationGuard";
import type { AiTemplateRow } from "@/lib/admin/aiTemplates";
const empty = { id: "", slug: "", title: "", promptKo: "", subjectHighlight: "", styleTemplateId: "", thumbnailPath: "", sortOrder: 0 };
type Item = AiTemplateRow & { thumbnailUrl: string | null; latestStyleVersion?: number | null };
const toForm = (item: Item) => ({ id: item.id, slug: item.slug, title: item.title, promptKo: item.prompt_ko, subjectHighlight: item.subject_highlight, styleTemplateId: item.style_template_id ?? "", thumbnailPath: item.thumbnail_path ?? "", sortOrder: item.sort_order });
/** What this screen shows, so the server can refuse a change based on an outdated card. */
const expectation = (item: Item) => ({ styleTemplateId: item.style_template_id, styleVersion: item.style_version ?? null, isPublic: item.is_public });
const fieldClass = "mt-1 w-full rounded-xl border border-tt-line bg-tt-surface px-3 py-2 text-tt-ink";
const moveClass = "size-8 rounded-lg border border-tt-line disabled:opacity-40";
async function api(url: string, init?: RequestInit) {
  const response = await fetch(url, init); const data = await response.json();
  if (!response.ok) throw new Error(data.error || "요청을 처리하지 못했습니다.");
  return data;
}
export default function AdminAiTemplatesClient() {
  const [items, setItems] = useState<Item[]>([]);
  const [form, setForm] = useState(empty);
  const [original, setOriginal] = useState(empty);
  const [editing, setEditing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    try { setItems((await api("/api/admin/ai-templates", { cache: "no-store" })).templates); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "목록을 불러오지 못했습니다."); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  const run = async (action: () => Promise<void>) => {
    setBusy(true); setError("");
    try { await action(); } catch (cause) { setError(cause instanceof Error ? cause.message : "요청을 처리하지 못했습니다."); }
    finally { setBusy(false); }
  };
  const styleDirty = useRef(false);
  const onStyleDirty = useCallback((dirty: boolean) => { styleDirty.current = dirty; }, []);
  const mayLeave = () => !styleDirty.current || window.confirm("저장하지 않은 그림체 문구 수정이 사라집니다. 계속할까요?");
  useAdminNavigationGuard(() => !mayLeave());
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => { if (styleDirty.current) event.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, []);
  const saved = editing ? items.find(item => item.id === form.id) : undefined;
  // An unsaved order holds only while the loaded list is still the one it started from.
  const [draft, setDraft] = useState<{ base: string[]; ids: string[] } | null>(null);
  const loadedIds = items.map(item => item.id);
  const order = draft && draft.base.join() === loadedIds.join() && draft.ids.join() !== loadedIds.join() ? draft : null;
  const shown = order ? order.ids.map(id => items.find(item => item.id === id)!) : items;
  const listRef = useRef<HTMLUListElement>(null);
  const moved = useRef<{ id: string; step: -1 | 1 } | null>(null);
  // Keeps the keyboard on the moved card; at either end the pressed button is disabled, so the other one takes over.
  useEffect(() => {
    const target = moved.current; moved.current = null;
    if (!target) return;
    const buttons = [...(listRef.current?.querySelectorAll<HTMLButtonElement>(`[data-move="${target.id}"]`) ?? [])];
    (target.step === 1 ? buttons.reverse() : buttons).find(button => !button.disabled)?.focus();
  }, [draft]);
  const move = (index: number, step: -1 | 1) => {
    const ids = shown.map(item => item.id);
    [ids[index], ids[index + step]] = [ids[index + step], ids[index]];
    moved.current = { id: shown[index].id, step };
    setDraft({ base: loadedIds, ids });
  };
  const saveOrder = () => run(async () => {
    try { await api("/api/admin/ai-templates/order", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids: order!.ids, expected: order!.base }) }); }
    // A refused save means the list moved on, so show the current one.
    catch (cause) { await load(); throw cause; }
    await load(); setDraft(null);
  });
  const edit = (item: Item) => { setForm(toForm(item)); setOriginal(toForm(item)); setEditing(true); };
  return <main className={adminPageClassName}><div className={adminPageNarrowClassName}>
    <AdminPageHeader eyebrow="AI Templates" title="AI 템플릿" description="프롬프트와 썸네일을 관리하고 갤러리에 공개합니다." />
    <p className="my-4 text-sm text-tt-ink-muted">공개 상태 변경은 최대 1분 후 사용자 화면에 반영됩니다.</p>
    {error ? <p role="alert" className="mb-4 rounded-xl border border-tt-line p-4 text-red-600">{error}</p> : null}
    <div className="mb-4 flex gap-3"><button disabled={busy} onClick={() => { if (!mayLeave()) return; setForm(empty); setEditing(true); }} className="rounded-xl bg-tt-ink px-4 py-2 text-tt-surface">새 템플릿</button><button disabled={busy || !order} onClick={() => void saveOrder()} className="rounded-xl border border-tt-line px-4 py-2 disabled:opacity-40">순서 저장</button><button disabled={busy} onClick={() => void load()}>새로고침</button></div>
    {editing ? <form aria-label="AI 템플릿 편집" className="mb-6 grid gap-4 rounded-2xl border border-tt-line bg-tt-surface p-5" onSubmit={event => { event.preventDefault(); if (mayLeave()) void run(async () => {
      const { id, ...fields } = form;
      const body = { ...fields, styleTemplateId: fields.styleTemplateId || null, thumbnailPath: fields.thumbnailPath || null };
      // An edit sends only what was changed here, so it cannot put back values someone else has replaced meanwhile.
      const changed = Object.fromEntries(Object.entries(body).filter(([key]) => form[key as keyof typeof form] !== original[key as keyof typeof original]));
      if (id && !saved) throw new Error("다른 곳에서 카드가 바뀌었습니다. 목록을 새로고침한 뒤 다시 시도해 주세요.");
      if (!saved || Object.keys(changed).length) await api(saved ? `/api/admin/ai-templates/${id}` : "/api/admin/ai-templates", { method: saved ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(saved ? { ...changed, expected: expectation(saved) } : body) });
      setEditing(false); setForm(empty); await load();
    }); }}>
      <label>슬러그<input required disabled={!!form.id || busy} pattern="[a-z0-9][a-z0-9\-]{1,39}" value={form.slug} onChange={e => setForm({ ...form, slug: e.target.value })} className={fieldClass} /></label>
      <label>제목<input required maxLength={40} value={form.title} disabled={busy} onChange={e => setForm({ ...form, title: e.target.value })} className={fieldClass} /></label>
      <label>프롬프트<textarea required maxLength={500} rows={4} value={form.promptKo} disabled={busy} onChange={e => setForm({ ...form, promptKo: e.target.value })} className={fieldClass} /></label>
      <label>강조 단어<input value={form.subjectHighlight} disabled={busy} onChange={e => setForm({ ...form, subjectHighlight: e.target.value })} className={fieldClass} /></label>
      <label>그림체 ID<input value={form.styleTemplateId} disabled={busy} pattern="[a-z0-9][a-z0-9\-]{1,39}" list="ai-style-ids" placeholder="비워 두면 그림체 없음" onChange={e => setForm({ ...form, styleTemplateId: e.target.value })} className={fieldClass} /><datalist id="ai-style-ids">{[...new Set(items.flatMap(item => item.style_template_id ?? []))].map(id => <option key={id} value={id} />)}</datalist></label>
      <label>WebP 썸네일<input type="file" accept="image/webp" disabled={busy || !form.slug} className={fieldClass} onChange={event => { const file = event.target.files?.[0]; if (!file) return; void run(async () => { const data = new FormData(); data.set("slug", form.slug); data.set("file", file); const result = await api("/api/admin/ai-templates/thumbnail", { method: "POST", body: data }); setForm(current => ({ ...current, thumbnailPath: result.thumbnailPath })); }); }} /></label>
      <p className="text-sm text-tt-ink-muted">{form.thumbnailPath ? "썸네일이 준비됐습니다." : "슬러그를 입력한 뒤 2MB 이하 WebP 이미지를 올려 주세요."}</p>
      <div className="flex gap-4"><button type="submit" disabled={busy} className="rounded-xl bg-tt-ink px-4 py-2 text-tt-surface">{busy ? "처리 중…" : "저장"}</button><button type="button" disabled={busy} onClick={() => { if (mayLeave()) setEditing(false); }}>취소</button></div>
    </form> : null}
    {saved?.style_template_id ? <AdminAiStylePanel key={`${saved.id}:${saved.style_template_id}`} card={{ id: saved.id, title: saved.title, styleId: saved.style_template_id, styleVersion: saved.style_version, isPublic: saved.is_public, promptKo: saved.prompt_ko }} onChanged={load} onDirtyChange={onStyleDirty} /> : null}
    {editing && form.styleTemplateId && form.styleTemplateId !== saved?.style_template_id ? <p className="mb-6 rounded-2xl border border-tt-line p-5 text-sm text-tt-ink-muted">카드를 저장한 뒤 다시 열면 이 그림체의 문구를 쓸 수 있습니다.</p> : null}
    {loading ? <p role="status">불러오는 중…</p> : items.length === 0 ? <p className="rounded-2xl border border-tt-line p-8 text-center">등록된 AI 템플릿이 없습니다.</p> : <ul ref={listRef} className="grid gap-3">{shown.map((item, index) => <li key={item.id} className="flex flex-wrap items-center gap-4 rounded-2xl border border-tt-line bg-tt-surface p-4">
      <div className="flex flex-col items-center gap-1 text-sm">
        <button type="button" data-move={item.id} aria-label={`${item.title} 위로 이동`} disabled={busy || index === 0} onClick={() => move(index, -1)} className={moveClass}>↑</button>
        <span className="text-tt-ink-muted">{index + 1}</span>
        <button type="button" data-move={item.id} aria-label={`${item.title} 아래로 이동`} disabled={busy || index === shown.length - 1} onClick={() => move(index, 1)} className={moveClass}>↓</button>
      </div>{item.thumbnailUrl ? <Image unoptimized src={item.thumbnailUrl} width={64} height={64} alt="" className="size-16 rounded-xl object-cover" /> : <span className="size-16 rounded-xl bg-tt-surface-quiet" />}
      <div className="min-w-0 flex-1"><strong>{item.title}</strong><p className="break-all text-sm text-tt-ink-muted">{item.slug} · {item.style_template_id ? `${item.style_template_id} · ${item.style_version ? `문구 버전 ${item.style_version}` : "공개된 문구 없음"}` : "그림체 지정 안 함"}</p>{item.latestStyleVersion && item.latestStyleVersion > (item.style_version ?? 0) ? <p className="mt-1 text-xs font-bold">미공개 수정 있음 · 버전 {item.latestStyleVersion}</p> : null}</div>
      <button role="switch" aria-checked={item.is_public} aria-label={`${item.title} 공개`} disabled={busy} className="rounded-full border border-tt-line px-3 py-2 text-sm" onClick={() => void run(async () => { await api(`/api/admin/ai-templates/${item.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ is_public: !item.is_public, expected: expectation(item) }) }); await load(); })}>{item.is_public ? "공개" : "비공개"}</button>
      <button disabled={busy} onClick={() => { if (item.id === saved?.id || mayLeave()) edit(item); }}>수정</button><button disabled={busy} onClick={() => { if (window.confirm(`‘${item.title}’ 템플릿을 삭제할까요?`)) void run(async () => { await api(`/api/admin/ai-templates/${item.id}`, { method: "DELETE" }); if (form.id === item.id) setEditing(false); await load(); }); }}>삭제</button>
    </li>)}</ul>}
  </div></main>;
}
