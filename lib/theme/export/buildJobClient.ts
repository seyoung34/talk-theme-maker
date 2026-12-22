import { setObservationStage } from "@/lib/ops/requestObservation";
import { createFixedLengthBody } from "@/lib/theme/export/fixedLengthBody";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { requestEnvironment, workerRequestContext } from "@/lib/cloudflare/workerRequestEnvironment";
import { createInputArchiveStream, INPUT_ARCHIVE_FILE_NAME, measureInputArchive } from "@/lib/theme/export/inputArchive";
import type { ResolvedCatalogManifestItem } from "@/lib/theme/assetCatalog/registry";

// Cloudflare Worker → GCP를 Workload Identity Federation(OIDC)으로 인증하고,
// 입력 번들을 GCS에 올린 뒤 Cloud Run Job 실행을 트리거한다. SA JSON 키는 사용하지 않는다.

const GCP_SCOPE = "https://www.googleapis.com/auth/cloud-platform";
const defaultCloudflareSubject = "cloudflare-worker-prod";
const oidcTokenTtlSeconds = 5 * 60;
const gcpRequestTimeoutMs = 30_000;
const cloudRunRequestTimeoutMs = 15_000;
const builderTokens = new Map<string, { token: string; expiresAt: number }>();
const idTokens = new Map<string, { token: string; expiresAt: number }>();
// Module scope on purpose: every request in the isolate shares one ID token issuance.
const idTokenRequests = new Map<string, Promise<string>>();
// Issuances whose own cleanup ran. A rejected one missing here was orphaned by its request.
const finalizedIdTokenRequests = new WeakSet<Promise<string>>();
const idTokenMaxTtlMs = 55 * 60_000;
const idTokenExpiryMarginMs = 5 * 60_000;
const idTokenWaitTimeoutMs = 10_000;
let oidcSigningKey: { material: string; key: CryptoKey } | null = null;

export function invalidateImpersonatedIdToken(token: string) {
  for (const [key, entry] of idTokens) {
    if (entry.token === token) idTokens.delete(key);
  }
}
// Builder access tokens: only completed token strings cross requests. In-flight I/O
// belongs to the initiating Worker request, so deduplication is keyed by its ExecutionContext.
const builderTokenRequests = new WeakMap<object, Map<string, Promise<string>>>();

/** Evict only the rejected token; never replay a possibly mutating request. */
export function invalidateBuilderAccessToken(accessToken: string) {
  for (const [key, entry] of builderTokens) {
    if (entry.token === accessToken) builderTokens.delete(key);
  }
}

type OidcPrivateJwk = JsonWebKey & { kid?: string; d?: string; n?: string; e?: string };

export type ExportManifestItem =
  | { path: string; field: string }
  | { path: string; serverAsset: string }
  | ResolvedCatalogManifestItem;

export type BuildInputFile = {
  field: string;
  bytes: Uint8Array;
};

export type ExportBuildBundle = {
  exportJobId: string;
  userId: string;
  themeId?: string;
  options: {
    mode: string;
    exportName: string;
    versionName?: string;
    applicationId?: string;
    themeIdentifier?: string;
  };
  manifest: ExportManifestItem[];
  files: BuildInputFile[];
};

export class BuildEnqueueError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly detail?: string,
    options: { ambiguous?: boolean } = {},
  ) {
    super(message);
    this.name = "BuildEnqueueError";
    this.ambiguous = options.ambiguous ?? false;
  }

  /**
   * The request may have reached Cloud Run even though its response was not
   * received. Such a failure must be reconciled instead of being refunded
   * immediately, because the job may still be running.
   */
  readonly ambiguous: boolean;
}

export type BuilderConfig = {
  projectId: string;
  wifAudience: string;
  oidcIssuer: string;
  oidcSubject: string;
  oidcPrivateJwk: OidcPrivateJwk;
  builderServiceAccount: string;
  inputBucket: string;
  outputBucket: string;
  jobRegion: string;
  jobName: string;
  jobNameEnv?: string;
};

export type BuilderPlatform = "android" | "ios";

export type BuilderRunResult = {
  operationName: string | null;
};

export type EnqueueBuildProgress = {
  onInputUploadStarted?: () => void | Promise<void>;
  onInputReady?: () => void | Promise<void>;
  onTriggering?: () => void | Promise<void>;
  onTriggered?: (result: BuilderRunResult) => void | Promise<void>;
};

export type EnqueueBuildOptions = {
  platform?: BuilderPlatform;
  jobNameEnv?: string;
  attempt?: number;
  progress?: EnqueueBuildProgress;
};

export type BuilderInputInspection = {
  complete: boolean;
  expectedObjectNames: string[];
  actualObjectNames: string[];
  missingObjectNames: string[];
};

export type BuilderExecution = {
  name: string;
  createTime?: string;
};

export function getBuilderJobNameEnv(platform: BuilderPlatform) {
  return platform === "ios" ? "GCP_IOS_BUILD_JOB_NAME" : "GCP_BUILD_JOB_NAME";
}

/**
 * Cloudflare Worker가 GCP 신원을 얻는 데 필요한 값만 모은 것.
 *
 * 빌드와 무관한 경로(예: catalog publish)도 같은 OIDC → STS → impersonation 체인을 쓴다.
 * 체인을 복제하면 issuer·subject·audience 규칙이 갈라지므로 여기 하나로 둔다.
 */
export type GcpOidcConfig = {
  wifAudience: string;
  oidcIssuer: string;
  oidcSubject: string;
  oidcPrivateJwk: OidcPrivateJwk;
};

export function readGcpOidcConfig(): GcpOidcConfig {
  const projectNumber = requireEnv("GCP_PROJECT_NUMBER");
  const poolId = optionalEnv("GCP_WIF_POOL_ID") ?? "vercel-pool";
  const providerId = optionalEnv("GCP_WIF_PROVIDER_ID") ?? "cloudflare-provider";
  return {
    wifAudience:
      optionalEnv("GCP_WIF_AUDIENCE") ??
      `//iam.googleapis.com/projects/${projectNumber}/locations/global/workloadIdentityPools/${poolId}/providers/${providerId}`,
    oidcIssuer: requireEnv("CLOUDFLARE_OIDC_ISSUER"),
    oidcSubject: optionalEnv("CLOUDFLARE_OIDC_SUBJECT") ?? defaultCloudflareSubject,
    oidcPrivateJwk: readPrivateJwk(),
  };
}

export function readBuilderConfig(options: { platform?: BuilderPlatform; jobNameEnv?: string } = {}): BuilderConfig {
  const projectId = requireEnv("GCP_PROJECT_ID");
  const jobNameEnv = options.jobNameEnv ?? (options.platform ? getBuilderJobNameEnv(options.platform) : "GCP_BUILD_JOB_NAME");
  return {
    projectId,
    ...readGcpOidcConfig(),
    builderServiceAccount: requireEnv("GCP_BUILDER_SA_EMAIL"),
    inputBucket: requireEnv("GCP_BUILD_INPUT_BUCKET"),
    outputBucket: requireEnv("GCP_BUILD_OUTPUT_BUCKET"),
    jobRegion: requireEnv("GCP_BUILD_JOB_REGION"),
    jobName: requireEnv(jobNameEnv),
    jobNameEnv,
  };
}

export async function enqueueBuild(bundle: ExportBuildBundle, options: EnqueueBuildOptions = {}): Promise<BuilderRunResult> {
  setObservationStage("input_upload", "gcp_auth", bundle.exportJobId);
  const config = readBuilderConfig(options);
  const accessToken = await getBuilderAccessToken(config);
  const prefix = bundle.exportJobId;
  // One archive object instead of one object per file. A Worker request is capped at
  // 50 subrequests and an Android theme can carry 40+ files, so per-file uploads
  // crossed that ceiling and killed the request mid-upload — before the catch block
  // could even record the failure. iOS has used this path since it was introduced.
  //
  // The archive is streamed rather than built in memory. Measuring first both sizes the
  // fixed-length body and rejects an oversized field or total before any request starts.
  const inputArchiveBytes = measureInputArchive(bundle.files);
  await options.progress?.onInputUploadStarted?.();

  const bundleJson = JSON.stringify({
    export_job_id: bundle.exportJobId,
    user_id: bundle.userId,
    ...(bundle.themeId ? { theme_id: bundle.themeId } : {}),
    options: {
      mode: bundle.options.mode,
      exportName: bundle.options.exportName,
      ...(bundle.options.versionName ? { versionName: bundle.options.versionName } : {}),
      ...(bundle.options.applicationId ? { applicationId: bundle.options.applicationId } : {}),
      ...(bundle.options.themeIdentifier ? { themeIdentifier: bundle.options.themeIdentifier } : {}),
    },
    manifest: bundle.manifest,
    files_archive: INPUT_ARCHIVE_FILE_NAME,
  });

  setObservationStage("input_upload", "gcs", bundle.exportJobId);
  await Promise.all([
    uploadObject(config.inputBucket, `${prefix}/bundle.json`, new TextEncoder().encode(bundleJson), "application/json", accessToken),
    uploadStreamedObject(
      config.inputBucket,
      `${prefix}/${INPUT_ARCHIVE_FILE_NAME}`,
      createInputArchiveStream(bundle.files),
      inputArchiveBytes,
      "application/octet-stream",
      accessToken,
    ),
  ]);
  await options.progress?.onInputReady?.();

  await options.progress?.onTriggering?.();
  setObservationStage("jobs_enqueue", "cloud_run", bundle.exportJobId);
  const result = await runBuilderJob(config, accessToken, {
    inputUri: `gs://${config.inputBucket}/${prefix}`,
    outputUri: `gs://${config.outputBucket}/${prefix}`,
    exportJobId: bundle.exportJobId,
    attempt: options.attempt ?? 0,
  });
  await options.progress?.onTriggered?.(result);
  return result;
}

// 자체 OIDC JWT → STS 토큰 교환 → 대상 SA impersonation 순으로 단명 액세스 토큰을 얻는다.
export async function getBuilderAccessToken(config: BuilderConfig) {
  const key = JSON.stringify([config.builderServiceAccount, config.wifAudience, config.oidcIssuer, config.oidcSubject, GCP_SCOPE, config.oidcPrivateJwk.n, config.oidcPrivateJwk.e, readKeyId(config.oidcPrivateJwk)]);
  const cached = builderTokens.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.token;
  builderTokens.delete(key);
  let requests: Map<string, Promise<string>> | undefined;
  try {
    const context = workerRequestContext() ?? getCloudflareContext().ctx;
    requests = builderTokenRequests.get(context);
    if (!requests) {
      requests = new Map();
      builderTokenRequests.set(context, requests);
    }
  } catch {
    // Local Node callers have no Worker request context; don't share in-flight I/O.
  }
  const existing = requests?.get(key);
  if (existing) return existing;
  const task = (async () => {
    const oidcToken = await signCloudflareOidcToken(config);
    const federatedToken = await exchangeStsToken(config.wifAudience, oidcToken);
    const result = await impersonateServiceAccount(config.builderServiceAccount, federatedToken, [GCP_SCOPE]);
    const expiresAt = Math.min(Date.now() + 60_000, Date.parse(result.expireTime ?? "") - 30_000);
    if (Number.isFinite(expiresAt) && expiresAt > Date.now()) {
      if (builderTokens.size >= 16) builderTokens.delete(builderTokens.keys().next().value!);
      builderTokens.set(key, { token: result.accessToken, expiresAt });
    }
    return result.accessToken;
  })();
  requests?.set(key, task);
  try {
    return await task;
  } finally {
    requests?.delete(key);
  }
}

/**
 * 임의의 대상 SA로 impersonation한다.
 *
 * 대상 SA마다 WIF 주체(`principal://…/subject/cloudflare-worker-prod`)에
 * `roles/iam.workloadIdentityUser`가 걸려 있어야 한다. 그 역할이 `getAccessToken`을 포함한다.
 */
export async function getImpersonatedAccessToken(
  serviceAccount: string,
  config: GcpOidcConfig,
  options: { scopes?: string[]; signal?: AbortSignal } = {},
) {
  const oidcToken = await signCloudflareOidcToken(config);
  const federatedToken = await exchangeStsToken(config.wifAudience, oidcToken, options.signal);
  return (await impersonateServiceAccount(serviceAccount, federatedToken, options.scopes ?? [GCP_SCOPE], options.signal)).accessToken;
}

export async function getImpersonatedIdToken(serviceAccount: string, config: GcpOidcConfig, audience: string) {
  const key = JSON.stringify([serviceAccount, audience, config.wifAudience, config.oidcIssuer, config.oidcSubject, config.oidcPrivateJwk.n, config.oidcPrivateJwk.e, readKeyId(config.oidcPrivateJwk)]);
  const cached = idTokens.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.token;
  idTokens.delete(key);

  // The wait is bounded because the request that started the issuance can be torn down
  // before it settles. The pending timer also keeps the waiting request from being
  // treated as hung by workerd.
  for (let pending = idTokenRequests.get(key); pending; pending = idTokenRequests.get(key)) {
    let token: string | null = null;
    try {
      token = await settledWithin(pending, idTokenWaitTimeoutMs);
    } catch (error) {
      // A real issuance failure is shared with every waiter. If the issuing request died
      // first, workerd rejects the wait without running its cleanup, so issue again here.
      if (finalizedIdTokenRequests.has(pending)) throw error;
    }
    if (token !== null) return token;
    if (idTokenRequests.get(key) === pending) idTokenRequests.delete(key);
  }

  const task: Promise<string> = issueImpersonatedIdToken(key, serviceAccount, config, audience).finally(() => {
    finalizedIdTokenRequests.add(task);
    if (idTokenRequests.get(key) === task) idTokenRequests.delete(key);
  });
  idTokenRequests.set(key, task);
  // Keep the issuing request alive for the other waiters even if its client disconnects.
  try {
    const context = workerRequestContext() ?? getCloudflareContext().ctx;
    context.waitUntil(task.catch(() => {}));
  } catch {
    // Local Node callers have no Worker request context.
  }
  return task;
}

/** Resolves to null when `task` has not settled in time; rejections pass through. */
async function settledWithin(task: Promise<string>, timeoutMs: number): Promise<string | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([task, new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), timeoutMs); })]);
  } finally {
    clearTimeout(timer);
  }
}

async function issueImpersonatedIdToken(key: string, serviceAccount: string, config: GcpOidcConfig, audience: string) {
  const oidc = await signCloudflareOidcToken(config);
  const federated = await exchangeStsToken(config.wifAudience, oidc);
  const token = await generateServiceAccountIdToken(serviceAccount, federated, audience);
  let expiresAt = NaN;
  try {
    const payload = JSON.parse(atob(token.split(".")[1].replaceAll("-", "+").replaceAll("_", "/")));
    if (typeof payload.exp === "number") {
      expiresAt = Math.min(Date.now() + idTokenMaxTtlMs, payload.exp * 1000 - idTokenExpiryMarginMs);
    }
  } catch { /* Invalid expiry must never enter the cache. */ }
  if (Number.isFinite(expiresAt) && expiresAt > Date.now()) {
    if (idTokens.size >= 16) idTokens.delete(idTokens.keys().next().value!);
    idTokens.set(key, { token, expiresAt });
  }
  return token;
}

async function generateServiceAccountIdToken(serviceAccount: string, federatedToken: string, audience: string) {
  const { response, payload } = await fetchWithTimeout(
    `https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/${encodeURIComponent(serviceAccount)}:generateIdToken`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${federatedToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({ audience, includeEmail: true }),
    },
    { code: "id_token_request_failed", message: "서비스 인증 요청에 실패했습니다.", timeoutMs: gcpRequestTimeoutMs },
    async (response) => ({ response, payload: await readJsonOrNull<{ token?: string }>(response) }),
  );
  if (!response.ok || typeof payload?.token !== "string" || !payload.token) {
    throw new BuildEnqueueError("id_token_failed", "서비스 인증에 실패했습니다.");
  }
  return payload.token;
}

async function signCloudflareOidcToken(config: GcpOidcConfig) {
  const now = Math.floor(Date.now() / 1000);
  const privateJwk = config.oidcPrivateJwk;
  const kid = readKeyId(privateJwk);
  const header = { alg: "RS256", typ: "JWT", kid };
  const payload = {
    iss: config.oidcIssuer,
    sub: config.oidcSubject,
    aud: config.wifAudience,
    iat: now,
    exp: now + oidcTokenTtlSeconds,
  };
  const signingInput = `${base64UrlJson(header)}.${base64UrlJson(payload)}`;
  const key = await importOidcSigningKey(privateJwk);
  const signature = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(signingInput));
  return `${signingInput}.${base64UrlEncode(new Uint8Array(signature))}`;
}

/** Importing the RSA key costs CPU, so it is reused until the configured key changes. */
async function importOidcSigningKey(privateJwk: OidcPrivateJwk) {
  const material = JSON.stringify(privateJwk);
  if (oidcSigningKey?.material === material) return oidcSigningKey.key;
  const key = await crypto.subtle.importKey(
    "jwk",
    privateJwk,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"],
  );
  oidcSigningKey = { material, key };
  return key;
}

async function exchangeStsToken(audience: string, subjectToken: string, signal?: AbortSignal) {
  const { response, payload } = await fetchWithTimeout(
    "https://sts.googleapis.com/v1/token",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        grantType: "urn:ietf:params:oauth:grant-type:token-exchange",
        audience,
        scope: GCP_SCOPE,
        requestedTokenType: "urn:ietf:params:oauth:token-type:access_token",
        subjectToken,
        subjectTokenType: "urn:ietf:params:oauth:token-type:jwt",
      }),
      signal,
    },
    {
      code: "sts_exchange_request_failed",
      message: "GCP 토큰 교환 요청에 실패했습니다.",
      timeoutMs: gcpRequestTimeoutMs,
    },
    async (response) => ({
      response,
      payload: await readJsonOrNull<{ access_token?: string }>(response),
    }),
  );
  if (!response.ok || !payload?.access_token) {
    throw new BuildEnqueueError("sts_exchange_failed", "GCP 토큰 교환에 실패했습니다.");
  }
  return payload.access_token;
}

async function impersonateServiceAccount(
  serviceAccount: string,
  federatedToken: string,
  scopes: string[],
  signal?: AbortSignal,
) {
  const { response, payload } = await fetchWithTimeout(
    `https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/${encodeURIComponent(serviceAccount)}:generateAccessToken`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${federatedToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({ scope: scopes }),
      signal,
    },
    {
      code: "impersonation_request_failed",
      message: "빌더 서비스 계정 인증 요청에 실패했습니다.",
      timeoutMs: gcpRequestTimeoutMs,
    },
    async (response) => ({
      response,
      payload: await readJsonOrNull<{ accessToken?: string; expireTime?: string }>(response),
    }),
  );
  if (!response.ok || !payload?.accessToken) {
    throw new BuildEnqueueError("impersonation_failed", "빌더 서비스 계정 인증에 실패했습니다.");
  }
  return { accessToken: payload.accessToken, expireTime: payload.expireTime };
}

/**
 * `duplex` is required by Node's fetch for a streaming body and is absent from `lib.dom`.
 * Declaring it here keeps the rest of the init type-checked.
 */
type StreamingRequestInit = RequestInit & { duplex?: "half" };

function uploadObjectUrl(bucket: string, objectName: string) {
  return `https://storage.googleapis.com/upload/storage/v1/b/${encodeURIComponent(bucket)}/o?uploadType=media&name=${encodeURIComponent(objectName)}`;
}

/**
 * Uploads `source` without ever holding the whole object in memory.
 *
 * A 50MB export already keeps the FormData and every decoded file alive against a 128MB
 * Worker limit; materialising the archive on top of that is what this avoids. The GCS
 * subrequest count is unchanged — still one request per object.
 */
export async function uploadStreamedObject(
  bucket: string,
  objectName: string,
  source: ReadableStream<Uint8Array>,
  contentLength: number,
  contentType: string,
  accessToken: string,
) {
  const { body, written, fixedLength } = createFixedLengthBody(source, contentLength);
  // Node's fetch rejects a stream body outright without `duplex` — "duplex option is
  // required when sending a body" — which would break `npm run dev` and any non-Workers
  // runtime before the request is even opened. `lib.dom` does not declare the field, so it
  // is added through a local type rather than a cast that would drop checking on the rest.
  const init: StreamingRequestInit = {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": contentType },
    body: body as unknown as BodyInit,
    // A `FixedLengthStream` body is a Workers construct that needs no such flag, so this is
    // set only on the fallback path.
    ...(fixedLength ? {} : { duplex: "half" as const }),
  };

  let response: Response;
  try {
    response = await fetchWithTimeout(uploadObjectUrl(bucket, objectName), init, {
      code: "gcs_upload_request_failed",
      message: "빌드 입력 업로드 요청에 실패했습니다.",
      timeoutMs: gcpRequestTimeoutMs,
    }, async (settled) => {
      await settled.arrayBuffer();
      return settled;
    });
  } catch (error) {
    // Settle the pipe before propagating so it cannot outlive the request.
    await written.catch(() => {});
    throw error;
  }

  // Checked before the status: a write that stopped early can still leave an object GCS
  // accepts, and a truncated archive would only fail much later inside the builder.
  try {
    await written;
  } catch (error) {
    throw new BuildEnqueueError(
      "gcs_upload_stream_failed",
      "빌드 입력 업로드에 실패했습니다.",
      error instanceof Error ? error.message : undefined,
    );
  }

  if (!response.ok) {
    throw new BuildEnqueueError("gcs_upload_failed", "빌드 입력 업로드에 실패했습니다.", `HTTP ${response.status}`);
  }
}

export async function uploadObject(bucket: string, objectName: string, bytes: Uint8Array, contentType: string, accessToken: string) {
  const url = uploadObjectUrl(bucket, objectName);
  const response = await fetchWithTimeout(url, {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": contentType },
    body: bytes as unknown as BodyInit,
  }, {
    code: "gcs_upload_request_failed",
    message: "빌드 입력 업로드 요청에 실패했습니다.",
    timeoutMs: gcpRequestTimeoutMs,
  }, async (response) => {
    await response.arrayBuffer();
    return response;
  });
  if (!response.ok) {
    throw new BuildEnqueueError("gcs_upload_failed", "빌드 입력 업로드에 실패했습니다.", `HTTP ${response.status}`);
  }
}

export async function runBuilderJob(
  config: BuilderConfig,
  accessToken: string,
  uris: { inputUri: string; outputUri: string; exportJobId?: string; attempt?: number },
): Promise<BuilderRunResult> {
  const url = buildRunJobUrl(config);
  const { response, body } = await fetchWithTimeout(url, {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      overrides: {
        containerOverrides: [
          {
            env: [
              { name: "GCS_INPUT_URI", value: uris.inputUri },
              { name: "GCS_OUTPUT_URI", value: uris.outputUri },
              ...(uris.exportJobId ? [{ name: "EXPORT_JOB_ID", value: uris.exportJobId }] : []),
              { name: "EXPORT_ENQUEUE_ATTEMPT", value: String(uris.attempt ?? 0) },
            ],
          },
        ],
      },
    }),
  }, {
    code: "job_run_request_failed",
    message: "Cloud Run 작업 실행 요청에 실패했습니다.",
    timeoutMs: cloudRunRequestTimeoutMs,
    ambiguousOnConsumeError: true,
  }, async (response) => ({ response, body: await response.text() }));
  if (!response.ok) {
    throw new BuildEnqueueError("job_run_failed", "빌드 작업 실행에 실패했습니다.", readHttpErrorDetail(response.status, body));
  }
  const payload = parseJsonOrNull<{ name?: unknown }>(body);
  return { operationName: typeof payload?.name === "string" && payload.name.trim() ? payload.name.trim() : null };
}

/**
 * Inspect the input prefix before using the one recovery retry. This keeps a
 * request that died during a partial upload from being retried with another
 * incomplete bundle.
 */
export async function inspectBuilderInput(
  config: BuilderConfig,
  accessToken: string,
  exportJobId: string,
): Promise<BuilderInputInspection> {
  const bundleObjectName = `${exportJobId}/bundle.json`;
  const bundleUrl = `https://storage.googleapis.com/storage/v1/b/${encodeURIComponent(config.inputBucket)}/o/${encodeURIComponent(bundleObjectName)}?alt=media`;
  const { response: bundleResponse, body: bundleBody } = await fetchWithTimeout(bundleUrl, {
    headers: { Authorization: `Bearer ${accessToken}` },
  }, {
    code: "gcs_input_inspection_failed",
    message: "빌드 입력 상태를 확인하지 못했습니다.",
    timeoutMs: gcpRequestTimeoutMs,
  }, async (response) => ({ response, body: await response.text() }));

  if (bundleResponse.status === 404) {
    return {
      complete: false,
      expectedObjectNames: [bundleObjectName],
      actualObjectNames: [],
      missingObjectNames: [bundleObjectName],
    };
  }
  if (!bundleResponse.ok) {
    throw new BuildEnqueueError("gcs_input_inspection_failed", "빌드 입력 상태를 확인하지 못했습니다.", readHttpErrorDetail(bundleResponse.status, bundleBody));
  }

  const bundle = parseJsonOrNull<{
    files_archive?: unknown;
    manifest?: unknown;
  }>(bundleBody);
  if (!bundle || (bundle.files_archive !== undefined && typeof bundle.files_archive !== "string") || !Array.isArray(bundle.manifest)) {
    throw new BuildEnqueueError("input_bundle_invalid", "빌드 입력 번들이 올바르지 않습니다.");
  }

  const expectedObjectNames = [bundleObjectName];
  if (typeof bundle.files_archive === "string" && bundle.files_archive.trim()) {
    expectedObjectNames.push(`${exportJobId}/${bundle.files_archive}`);
  } else {
    const fields = new Set<string>();
    for (const item of bundle.manifest) {
      if (isRecord(item) && typeof item.field === "string" && item.field.trim()) fields.add(item.field);
    }
    for (const field of fields) expectedObjectNames.push(`${exportJobId}/files/${field}`);
  }

  const query = new URLSearchParams({ prefix: `${exportJobId}/`, maxResults: "1000" });
  const listUrl = `https://storage.googleapis.com/storage/v1/b/${encodeURIComponent(config.inputBucket)}/o?${query.toString()}`;
  const { response: listResponse, payload } = await fetchWithTimeout(listUrl, {
    headers: { Authorization: `Bearer ${accessToken}` },
  }, {
    code: "gcs_input_inspection_failed",
    message: "빌드 입력 상태를 확인하지 못했습니다.",
    timeoutMs: gcpRequestTimeoutMs,
  }, async (response) => ({
    response,
    payload: await readJsonOrNull<{ items?: Array<{ name?: unknown }> }>(response),
  }));
  if (!listResponse.ok) {
    throw new BuildEnqueueError("gcs_input_inspection_failed", "빌드 입력 상태를 확인하지 못했습니다.", `HTTP ${listResponse.status}`);
  }
  if (!isRecord(payload) || (payload.items !== undefined && !Array.isArray(payload.items))) {
    throw new BuildEnqueueError("gcs_input_inspection_failed", "빌드 입력 상태를 확인하지 못했습니다.", "invalid GCS object list response");
  }

  const actualObjectNames = (payload.items ?? [])
    .filter(isRecord)
    .map((item) => item.name)
    .filter((name): name is string => typeof name === "string");
  const actualObjects = new Set(actualObjectNames);
  const missingObjectNames = expectedObjectNames.filter((name) => !actualObjects.has(name));
  return { complete: missingObjectNames.length === 0, expectedObjectNames, actualObjectNames, missingObjectNames };
}

/** Find an execution created by this export after an ambiguous run response. */
export async function findBuilderExecution(
  config: BuilderConfig,
  accessToken: string,
  exportJobId: string,
  options: { createdAt?: string; maxPages?: number } = {},
): Promise<BuilderExecution | null> {
  const projectId = validatePathSegment(config.projectId, "GCP_PROJECT_ID");
  const jobRegion = validatePathSegment(config.jobRegion, "GCP_BUILD_JOB_REGION");
  const jobName = validatePathSegment(config.jobName, config.jobNameEnv ?? "GCP_BUILD_JOB_NAME");
  let pageToken: string | undefined;
  const maxPages = Math.min(10, Math.max(1, Math.floor(options.maxPages ?? 10)));
  for (let page = 0; page < maxPages; page += 1) {
    const query = new URLSearchParams({ pageSize: "100" });
    if (pageToken) query.set("pageToken", pageToken);
    const url = `https://run.googleapis.com/v2/projects/${encodeURIComponent(projectId)}/locations/${encodeURIComponent(jobRegion)}/jobs/${encodeURIComponent(jobName)}/executions?${query.toString()}`;
    const { response, payload } = await fetchWithTimeout(url, {
      headers: { Authorization: `Bearer ${accessToken}` },
    }, {
      code: "builder_execution_lookup_failed",
      message: "빌드 실행 상태를 확인하지 못했습니다.",
      timeoutMs: cloudRunRequestTimeoutMs,
    }, async (response) => ({
      response,
      payload: await readJsonOrNull<{ executions?: unknown[]; nextPageToken?: unknown }>(response),
    }));
    if (response.status === 404) return null;
    if (!response.ok) {
      throw new BuildEnqueueError("builder_execution_lookup_failed", "빌드 실행 상태를 확인하지 못했습니다.", `HTTP ${response.status}`);
    }
    if (!isRecord(payload) || (payload.executions !== undefined && !Array.isArray(payload.executions)) || (payload.nextPageToken !== undefined && typeof payload.nextPageToken !== "string")) {
      throw new BuildEnqueueError("builder_execution_lookup_failed", "빌드 실행 상태를 확인하지 못했습니다.", "invalid Cloud Run execution list response");
    }

    const executions = payload.executions ?? [];
    for (const value of executions) {
      if (!isRecord(value) || typeof value.name !== "string") continue;
      if (executionBelongsToExport(value, exportJobId)) {
        return {
          name: value.name,
          createTime: typeof value.createTime === "string" ? value.createTime : undefined,
        };
      }
    }

    const nextPageToken = payload.nextPageToken || undefined;
    if (!nextPageToken) return null;

    // Cloud Run returns executions newest first. Once every usable timestamp in
    // this page predates the export reservation, older pages cannot contain its
    // execution. This also keeps a busy job from making recovery unbounded.
    if (options.createdAt && executions.length > 0 && executions.every((value) => {
      if (!isRecord(value) || typeof value.createTime !== "string") return false;
      const executionTime = Date.parse(value.createTime);
      const exportTime = Date.parse(options.createdAt!);
      return Number.isFinite(executionTime) && Number.isFinite(exportTime) && executionTime < exportTime;
    })) return null;

    pageToken = nextPageToken;
  }
  // An incomplete search is not evidence that no execution exists. In particular,
  // never trigger another job after exhausting the request's lookup budget.
  throw new BuildEnqueueError("builder_execution_lookup_incomplete", "빌드 실행 상태 조회를 다음 요청에서 다시 시도합니다.");
}

function requireEnv(name: string) {
  const value = optionalEnv(name);
  if (!value) throw new BuildEnqueueError("missing_config", "빌드 서비스 설정이 완료되지 않았습니다.");
  return value;
}

function optionalEnv(name: string) {
  const value = requestEnvironment()[name]?.trim();
  return value || undefined;
}

function buildRunJobUrl(config: Pick<BuilderConfig, "projectId" | "jobRegion" | "jobName" | "jobNameEnv">) {
  const projectId = validatePathSegment(config.projectId, "GCP_PROJECT_ID");
  const jobRegion = validatePathSegment(config.jobRegion, "GCP_BUILD_JOB_REGION");
  const jobName = validatePathSegment(config.jobName, config.jobNameEnv ?? "GCP_BUILD_JOB_NAME");
  return `https://run.googleapis.com/v2/projects/${encodeURIComponent(projectId)}/locations/${encodeURIComponent(jobRegion)}/jobs/${encodeURIComponent(jobName)}:run`;
}

function validatePathSegment(value: string, envName: string) {
  const normalized = value.trim();
  if (!normalized || /[\s/\\]/.test(normalized)) {
    throw new BuildEnqueueError("invalid_config", `${envName} 설정이 올바르지 않습니다.`);
  }
  return normalized;
}

async function fetchWithTimeout(
  input: RequestInfo | URL,
  init: RequestInit,
  options: FetchTimeoutOptions,
): Promise<Response>;
async function fetchWithTimeout<T>(
  input: RequestInfo | URL,
  init: RequestInit,
  options: FetchTimeoutOptions,
  consumeResponse: (response: Response) => Promise<T>,
): Promise<T>;
async function fetchWithTimeout<T>(
  input: RequestInfo | URL,
  init: RequestInit,
  options: FetchTimeoutOptions,
  consumeResponse?: (response: Response) => Promise<T>,
): Promise<Response | T> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), options.timeoutMs);
  const externalSignal = init.signal;
  const abortFromExternalSignal = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) controller.abort();
    else externalSignal.addEventListener("abort", abortFromExternalSignal, { once: true });
  }
  try {
    const response = await fetch(input, { ...init, signal: controller.signal });
    if (response.status === 401) {
      const authorization = new Headers(init.headers).get("Authorization");
      if (authorization?.startsWith("Bearer ")) invalidateBuilderAccessToken(authorization.slice(7));
    }
    return consumeResponse
      ? await awaitWithAbort(consumeResponse(response), controller.signal)
      : response;
  } catch (error) {
    const detail = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
    throw new BuildEnqueueError(options.code, options.message, detail.slice(0, 240), {
      ambiguous: Boolean(consumeResponse && options.ambiguousOnConsumeError),
    });
  } finally {
    clearTimeout(timeoutId);
    externalSignal?.removeEventListener("abort", abortFromExternalSignal);
  }
}

type FetchTimeoutOptions = {
  code: string;
  message: string;
  timeoutMs: number;
  ambiguousOnConsumeError?: boolean;
};

async function readJsonOrNull<T>(response: Response): Promise<T | null> {
  try {
    return await response.json() as T;
  } catch (error) {
    if (isAbortError(error)) throw error;
    return null;
  }
}

async function awaitWithAbort<T>(operation: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let settled = false;
    const cleanup = () => signal.removeEventListener("abort", onAbort);
    const resolveOnce = (value: T) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(value);
    };
    const rejectOnce = (error: unknown) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(error);
    };
    const onAbort = () => rejectOnce(createAbortError());

    signal.addEventListener("abort", onAbort, { once: true });
    if (signal.aborted) {
      onAbort();
      return;
    }
    operation.then(resolveOnce, rejectOnce);
  });
}

function createAbortError() {
  const error = new Error("The operation was aborted.");
  error.name = "AbortError";
  return error;
}

function isAbortError(error: unknown): error is Error {
  return error instanceof Error && error.name === "AbortError";
}

function readHttpErrorDetail(status: number, body: string) {
  const normalizedBody = body.trim().replace(/\s+/g, " ");
  return `HTTP ${status}${normalizedBody ? `: ${normalizedBody}` : ""}`.slice(0, 800);
}

function parseJsonOrNull<T>(body: string): T | null {
  if (!body.trim()) return null;
  try {
    return JSON.parse(body) as T;
  } catch {
    return null;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function executionBelongsToExport(value: Record<string, unknown>, exportJobId: string) {
  // Execution.template is a Cloud Run v2 TaskTemplate. Job.template is an
  // ExecutionTemplate, but the execution-list endpoint returns Executions.
  const taskTemplate = isRecord(value.template) ? value.template : null;
  const containers = taskTemplate && Array.isArray(taskTemplate.containers) ? taskTemplate.containers : [];
  for (const container of containers) {
    if (!isRecord(container) || !Array.isArray(container.env)) continue;
    for (const env of container.env) {
      if (!isRecord(env) || typeof env.name !== "string" || typeof env.value !== "string") continue;
      if (env.name === "EXPORT_JOB_ID" && env.value === exportJobId) return true;
      if (env.name === "GCS_INPUT_URI" && env.value.endsWith(`/${exportJobId}`)) return true;
    }
  }
  return false;
}

function readPrivateJwk() {
  const raw = requireEnv("CLOUDFLARE_OIDC_PRIVATE_JWK");
  try {
    const parsed = JSON.parse(raw) as OidcPrivateJwk;
    if (parsed.kty !== "RSA" || parsed.alg !== "RS256" || !parsed.n || !parsed.e || !parsed.d) {
      throw new Error("invalid private jwk");
    }
    return parsed;
  } catch {
    throw new BuildEnqueueError("invalid_oidc_private_key", "OIDC 서명 키 설정이 올바르지 않습니다.");
  }
}

function readKeyId(jwk: OidcPrivateJwk) {
  const kid = typeof jwk.kid === "string" && jwk.kid.trim() ? jwk.kid.trim() : requestEnvironment().CLOUDFLARE_OIDC_KEY_ID;
  if (!kid) throw new BuildEnqueueError("missing_oidc_key_id", "OIDC 서명 키 ID 설정이 없습니다.");
  return kid;
}

function base64UrlJson(value: unknown) {
  return base64UrlEncode(new TextEncoder().encode(JSON.stringify(value)));
}

function base64UrlEncode(bytes: Uint8Array) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/g, "");
}
