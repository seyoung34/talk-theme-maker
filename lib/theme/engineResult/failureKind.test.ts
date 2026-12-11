import { expect, it } from "vitest";
import { classifyAiFailure } from "./failureKind";
it.each([
  [{ code: "MODERATION_BLOCKED", status: 403 }, "safety"],
  [{ kind: "policy_refusal" }, "safety"],
  [{ code: "ENGINE_NOT_CONFIGURED" }, "not_configured"],
  [{ status: 403 }, "not_configured"],
  [{ code: "AI_INTAKE_PAUSED", status: 503 }, "paused"],
  [{ network: true }, "network"],
  [{ status: 503 }, "engine"],
  [{ code: "OTHER" }, "engine"],
  [{}, "unknown"],
] as const)("classifies %j", (input, expected) => expect(classifyAiFailure(input)).toBe(expected));
