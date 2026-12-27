export const templateConceptParam = "concept";
function clean(value: string) { return value.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 120); }
export function buildTemplateHref(concept: string | undefined, opts: { safety: boolean }): string {
  const value = clean(concept ?? "");
  return opts.safety || !value ? "/template" : `/template?${new URLSearchParams({ tab: "ai", concept: value, from: "ai_failure" })}`;
}
export function readTemplateConceptParam(search: string): string {
  return clean(new URLSearchParams(search).get(templateConceptParam) ?? "");
}
