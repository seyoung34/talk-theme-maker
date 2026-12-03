export function showLocalTemplate(env: string | undefined, supabaseUrl: string | undefined, loading: boolean, count: number) {
  return env !== "production" && (!supabaseUrl || (!loading && count === 0));
}
