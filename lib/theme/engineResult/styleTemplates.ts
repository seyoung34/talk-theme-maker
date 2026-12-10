export const engineStyleTemplateIds = ["wobbly-handdrawn", "soft-paper-cut", "pixel-art"] as const;
export type EngineStyleTemplateId = typeof engineStyleTemplateIds[number];
export function isEngineStyleTemplateId(value: unknown): value is EngineStyleTemplateId {
  return typeof value === "string" && (engineStyleTemplateIds as readonly string[]).includes(value);
}
