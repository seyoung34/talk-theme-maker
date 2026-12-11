export type AiFailureKind = "safety" | "not_configured" | "network" | "paused" | "engine" | "unknown";

export function classifyAiFailure(input: { code?: string; status?: number; kind?: string; network?: boolean }): AiFailureKind {
  if (input.code === "AI_INTAKE_PAUSED") return "paused";
  if (/moderation|safety|blocked|policy|refus/i.test(`${input.code ?? ""} ${input.kind ?? ""}`)) return "safety";
  if (input.code === "ENGINE_NOT_CONFIGURED" || input.status === 403) return "not_configured";
  if (input.network && input.code === undefined && input.status === undefined) return "network";
  if (input.code || input.kind || (input.status !== undefined && input.status >= 400)) return "engine";
  return "unknown";
}
