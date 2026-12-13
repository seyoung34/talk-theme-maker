"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Sparkles } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { createRoleTemplate, CreateRoleTemplateError, type CreateRoleTemplateClient } from "@/lib/theme/systemTemplates/createRoleTemplate";
import { templateNameMaxLength, validateTemplateName } from "@/lib/theme/templateName";
import { templateStartStorageKey } from "@/lib/theme/templates";

/**
 * Creates a system template in one step with both Android and iOS variants (private draft)
 * and opens `/admin/edit` directly in unified role-editing mode.
 */
export default function AdminCreateRoleTemplate({ onCreated }: { onCreated?: (bundleId: string) => void }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const validation = validateTemplateName(title);
    if (validation.error) { setError(validation.error); return; }
    const client = createClient() as unknown as CreateRoleTemplateClient;
    setBusy(true);
    setError(null);
    try {
      const created = await createRoleTemplate(client, { title: validation.value });
      localStorage.setItem(
        templateStartStorageKey,
        JSON.stringify({
          templateId: "basic",
          platform: "android",
          systemTemplateId: created.androidVariantId,
          systemTemplateBundleId: created.bundleId,
          editMode: "admin",
        }),
      );
      setOpen(false);
      setTitle("");
      onCreated?.(created.bundleId);
      router.push("/admin/edit");
    } catch (reason) {
      setError(reason instanceof CreateRoleTemplateError ? reason.message : "시스템 템플릿을 만들지 못했습니다.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button
        type="button"
        className="inline-flex h-10 items-center gap-2 rounded-lg bg-[var(--color-inverse-surface)] px-4 text-sm font-semibold text-[var(--color-inverse-on-surface)] transition hover:opacity-90"
        onClick={() => { setOpen(true); setError(null); }}
      >
        <Sparkles className="size-4" aria-hidden="true" />
        새 시스템 템플릿
      </button>
      {open ? (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-label="새 시스템 템플릿 만들기">
          <form onSubmit={(event) => void submit(event)} className="grid w-full max-w-md gap-4 rounded-2xl bg-white p-5 shadow-xl">
            <div className="grid gap-1">
              <h2 className="text-lg font-black text-[var(--color-on-surface)]">새 시스템 템플릿</h2>
              <p className="text-xs leading-5 text-[var(--color-on-surface-variant)]">
                Android와 iOS 버전을 비공개 초안으로 함께 만든 뒤 편집 화면을 엽니다. 편집 화면에서 공통 항목을 한 번에 수정하고 양 플랫폼을 전환해 확인할 수 있습니다.
              </p>
            </div>
            <label className="grid gap-1.5 text-xs font-bold text-[var(--color-on-surface)]">
              템플릿 이름
              <input
                autoFocus
                type="text"
                maxLength={templateNameMaxLength}
                value={title}
                onChange={(event) => setTitle(event.currentTarget.value)}
                placeholder="예: 모카 곰돌이"
                className="h-10 rounded-lg border border-[var(--color-outline-variant)] px-3 text-sm font-medium outline-none focus:border-[var(--color-on-surface)]"
              />
            </label>
            {error ? <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">{error}</p> : null}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => setOpen(false)}
                className="inline-flex h-9 items-center rounded-lg border border-[var(--color-outline-variant)] px-3 text-sm font-semibold text-[var(--color-on-surface)]"
              >
                취소
              </button>
              <button
                type="submit"
                disabled={busy}
                className="inline-flex h-9 items-center rounded-lg bg-[var(--color-inverse-surface)] px-4 text-sm font-semibold text-[var(--color-inverse-on-surface)] disabled:opacity-50"
              >
                {busy ? "만드는 중..." : "만들고 편집하기"}
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </>
  );
}
