export type RevisionTarget = { kind: string; state: "queued" | "running" | "succeeded" | "failed" | "ignored" | "skipped"; imageCalls?: number; costUsd?: number | null };
export function readRevisionTargets(raw: unknown): RevisionTarget[] | undefined {
  if (!Array.isArray(raw) || !raw.length) return undefined;
  const states = ["queued", "running", "succeeded", "failed", "ignored", "skipped"];
  if (!raw.every(v => v && typeof v.kind === "string" && states.includes(v.state))) return undefined;
  return raw.map(v => ({ kind: v.kind, state: v.state, ...(Number.isSafeInteger(v.imageCalls) && v.imageCalls >= 0 ? { imageCalls: v.imageCalls } : {}), costUsd: typeof v.costUsd === "number" && Number.isFinite(v.costUsd) && v.costUsd >= 0 ? v.costUsd : null }));
}
export function revisionBilling(raw: unknown) {
  const targets = readRevisionTargets(raw);
  const priced = targets?.filter(t => typeof t.costUsd === "number");
  return { costUsd: priced?.length ? priced.reduce((sum, t) => sum + t.costUsd!, 0) : null,
    refund: !!targets?.some(t => t.state === "failed" || t.state === "ignored") && targets.every(t => !["queued", "running"].includes(t.state)) };
}
