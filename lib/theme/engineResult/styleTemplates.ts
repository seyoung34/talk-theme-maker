const styleIdPattern = /^[a-z0-9][a-z0-9-]{1,39}$/;
/** Format check only. Which styles exist is decided by the database when a job is created, so new styles need no app deploy. */
export function isEngineStyleTemplateId(value: unknown): value is string {
  return typeof value === "string" && styleIdPattern.test(value);
}
