import { byteRange, maxBytes, partialInfo } from "./previewRange";
import { createAdminClient } from "@/lib/supabase/server";
import { resolveExportDownload } from "@/lib/theme/export/asyncExportStatus";
import { safeDiagnosticErrorCode } from "./exportDiagnostics";

type Job = {
  id: string;
  user_id: string | null;
  platform: "android" | "ios";
  status: "pending" | "succeeded" | "failed";
  stage: string | null;
  error_code: string | null;
  completed_at: string | null;
  created_at: string;
  export_name: string | null;
  file_name: string | null;
  output_bytes: number | null;
  export_backend: string;
};

const fields = "id,user_id,platform,status,stage,error_code,created_at,completed_at,export_name,file_name,output_bytes,export_backend";

function expired(job: Job) {
  return job.status === "succeeded" && !!job.completed_at &&
    Date.parse(job.completed_at) + 7 * 86400000 <= Date.now();
}

/** uuid 열은 ilike를 쓸 수 없어, 앞자리 검색을 uuid 범위 비교로 바꾼다. */
function uuidRange(prefix: string) {
  const hex = prefix.trim().replace(/-/g, "").toLowerCase();
  if (!/^[\da-f]{1,32}$/.test(hex)) return null;
  return ["0", "f"].map((fill) => hex.padEnd(32, fill).replace(/^(.{8})(.{4})(.{4})(.{4})/, "$1-$2-$3-$4-"));
}

export async function recentExports(params: URLSearchParams) {
  let query = createAdminClient().from("export_jobs").select(fields);
  const platform = params.get("platform");
  const status = params.get("status");
  const search = params.get("q")?.trim();
  if (search) {
    const range = uuidRange(search);
    if (!range) return [];
    const [from, to] = range;
    query = query.or(`and(id.gte.${from},id.lte.${to}),and(user_id.gte.${from},user_id.lte.${to})`);
  }
  if (platform === "android" || platform === "ios") query = query.eq("platform", platform);
  if (status === "succeeded" || status === "failed" || status === "pending") query = query.eq("status", status);
  const { data, error } = await query.order("created_at", { ascending: false }).limit(50);
  if (error) throw error;
  return (data ?? []).map((row: Job) => ({
    ...row,
    error_code: row.error_code ? safeDiagnosticErrorCode(row.error_code) : null,
    user_id: row.user_id?.slice(0, 8),
    expired: expired(row),
    previewable: !expired(row) && row.status === "succeeded" && !!row.file_name && (row.output_bytes ?? 0) <= maxBytes,
  }));
}

export type ExportRow = Awaited<ReturnType<typeof recentExports>>[number];

export async function exportPreview(id: string, range: string | null = null) {
  const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
  const fail = (status: number) => new Response(null, { status, headers });
  if (!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id)) return fail(400);
  const { data: job, error } = await createAdminClient().from("export_jobs").select(fields).eq("id", id).maybeSingle();
  if (error) throw error;
  if (!job || expired(job) || !job.user_id || job.status !== "succeeded" || !job.file_name ||
      /[\\/]/.test(job.file_name) || !/\.(apk|ktheme|zip)$/i.test(job.file_name)) return fail(410);
  if (job.output_bytes > maxBytes) return fail(413);
  if (range !== null && !byteRange(range, job.output_bytes ?? maxBytes)) return fail(416);
  const result = await resolveExportDownload(job.user_id, id, job.platform);
  if (result.kind !== "ready") return fail(410);
  const response = await fetch(result.downloadUrl, {
    // workerd rejects redirect: "error". Never follow a signed URL redirect.
    headers: range ? { Range: range } : undefined,
    redirect: "manual", cache: "no-store", signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok || !response.body) {
    await response.body?.cancel();
    if (response.status === 416) return fail(416);
    if (response.status === 404) return fail(410);
    console.error("admin_export_preview", { code: response.status, message: "GCS download failed or returned no body" });
    return fail(502);
  }
  if (Number(response.headers.get("content-length")) > maxBytes) {
    await response.body.cancel();
    return fail(413);
  }
  const partial = range && response.status === 206 ? partialInfo(response.headers, range) : undefined;
  if (response.status !== 200 && !partial) {
    await response.body.cancel();
    return fail(502);
  }
  const outgoing = new Headers({ ...headers, "Content-Type": "application/octet-stream", "Accept-Ranges": "bytes" });
  if (partial) {
    outgoing.set("Content-Range", response.headers.get("content-range")!);
    outgoing.set("Content-Length", String(partial.length));
    // Workers derives Content-Length from the stream.
    const Fixed = (globalThis as typeof globalThis & {
      FixedLengthStream?: new (length: number) => ReadableWritablePair<Uint8Array, Uint8Array>;
    }).FixedLengthStream;
    if (Fixed) return new Response(response.body.pipeThrough(new Fixed(partial.length)), { status: 206, headers: outgoing });
  }
  let bytes = 0;
  const bounded = response.body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      bytes += chunk.length;
      if (bytes > (partial?.length ?? maxBytes)) throw new Error("preview_too_large");
      controller.enqueue(chunk);
    },
    flush() {
      if (partial && bytes !== partial.length) throw Error("truncated");
    },
  }));
  return new Response(bounded, { status: response.status, headers: outgoing });
}
