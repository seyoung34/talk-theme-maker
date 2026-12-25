import { AiEngineClientError } from "@/lib/theme/engineResult/client";

export type AiRequestKey = { signature: string; key: string };

export function keyAfterFailure(current: AiRequestKey | null, submittedKey: string, cause: unknown): AiRequestKey | null {
  if (current?.key === submittedKey && cause instanceof AiEngineClientError &&
      (cause.code === "AI_REQUEST_CLOSED" || cause.code === "AI_INTAKE_PAUSED")) return null;
  return current;
}
