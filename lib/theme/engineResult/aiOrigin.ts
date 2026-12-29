import type { AiProjectState } from "./aiProject";

/** Version 1 uses the role fingerprints produced by captureBaseline. */
export type AiOrigin = {
  jobId: string;
  appliedManifestRevision: number;
  baselineVersion: 1;
  baseline: Record<string, string>;
  acceptedBackgroundId?: string;
};

export function readAiOrigin(raw: unknown): AiOrigin | undefined {
  if (!raw || typeof raw !== "object") return;
  const value = raw as AiOrigin;
  if (typeof value.jobId !== "string" || !value.jobId || !Number.isSafeInteger(value.appliedManifestRevision) || value.appliedManifestRevision < 1 || value.baselineVersion !== 1 || !value.baseline || typeof value.baseline !== "object" || Array.isArray(value.baseline) || Object.values(value.baseline).some(v => typeof v !== "string") || (value.acceptedBackgroundId !== undefined && typeof value.acceptedBackgroundId !== "string")) return;
  return { jobId: value.jobId, appliedManifestRevision: value.appliedManifestRevision, baselineVersion: 1, baseline: { ...value.baseline }, ...(value.acceptedBackgroundId !== undefined ? { acceptedBackgroundId: value.acceptedBackgroundId } : {}) };
}

export function aiOriginFromProject(project: AiProjectState): AiOrigin {
  return { jobId: project.jobId, appliedManifestRevision: project.appliedRevision, baselineVersion: 1, baseline: { ...project.baseline }, ...(project.applied?.background !== undefined ? { acceptedBackgroundId: project.applied.background } : {}) };
}
