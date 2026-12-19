import { editableKinds, type EditableKind } from "@/lib/theme/engineResult/client";

export type RevisionBody = { baseManifestRevision?: number; instruction?: string; selectedKind?: EditableKind; confirmedKinds?: EditableKind[]; dryRun?: boolean; idempotencyKey?: string };
export function readRevisionBody(raw: unknown): { ok: true; value: RevisionBody } | { ok: false; error: string } {
  const invalid = { ok: false as const, error: "수정 요청 형식이 올바르지 않아요." };
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return invalid;
  const r = raw as Record<string, unknown>;
  const value: RevisionBody = {};
  const kind = (v: unknown): v is EditableKind => typeof v === "string" && (editableKinds as readonly string[]).includes(v);
  if (r.baseManifestRevision !== undefined) { if (!Number.isSafeInteger(r.baseManifestRevision) || (r.baseManifestRevision as number) < 1) return invalid; value.baseManifestRevision = r.baseManifestRevision as number; }
  if (r.instruction !== undefined) {
    if (typeof r.instruction !== "string") return invalid;
    value.instruction = r.instruction.trim();
    if (value.instruction.length > 500) return { ok: false, error: "수정 요청은 500자 이하로 입력해 주세요." };
  }
  if (r.selectedKind !== undefined) { if (!kind(r.selectedKind)) return invalid; value.selectedKind = r.selectedKind; }
  if (r.confirmedKinds !== undefined) {
    if (!Array.isArray(r.confirmedKinds) || r.confirmedKinds.length < 1 || r.confirmedKinds.length > editableKinds.length || !r.confirmedKinds.every(kind)) return invalid;
    value.confirmedKinds = [...new Set(r.confirmedKinds)];
  }
  if (r.dryRun !== undefined) { if (typeof r.dryRun !== "boolean") return invalid; value.dryRun = r.dryRun; }
  if (r.idempotencyKey !== undefined) {
    if (typeof r.idempotencyKey !== "string" || !/^[A-Za-z0-9_.:-]{8,100}$/.test(r.idempotencyKey)) return invalid;
    value.idempotencyKey = r.idempotencyKey;
  }
  if (!value.dryRun && !value.idempotencyKey) return { ok: false, error: "중복 방지 키가 필요합니다." };
  return { ok: true, value };
}
