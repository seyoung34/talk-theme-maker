/**
 * 개발 전용: 로컬 factory-v2가 남긴 결과 폴더를 브라우저에서 고른 파일 목록으로 읽는다.
 * 네트워크·엔진 호출 없이 `assembleEngineResultForEditor`에 넘길 `manifest`와 `files`를 만든다.
 *
 * 받는 폴더는 두 가지다. 자산 경로는 둘 다 "폴더 루트" 기준 상대 경로다(manifest v1 계약).
 * 1. 엔진 작업 폴더(`<V2_JOBS_ROOT>/<jobId>`): `engine/results/result-<n>.json` 중 가장 큰 n을 쓴다.
 * 2. 따로 보관한 폴더: 루트의 `manifest.json`.
 * 작업 폴더 안의 `kit/**\/manifest.json`·`compositions/**\/manifest.json`은 결과 계약이 아니라서 후보에서 뺀다.
 */
import { listBubbleMaterialPaths, listSlotAssetPaths, parseEngineResultManifest, type EngineResultManifest } from "./manifest";

export type LocalResultFolderOutcome =
  | { ok: true; manifest: EngineResultManifest; files: Map<string, Blob>; manifestPath: string }
  | { ok: false; message: string; details: string[] };

const resultFile = /(^|\/)engine\/results\/result-([0-9]+)\.json$/;
const maxManifestBytes = 5 * 1024 * 1024;
const maxDetails = 8;

function fail(message: string, details: string[] = []): LocalResultFolderOutcome {
  const rest = details.length - maxDetails;
  return { ok: false, message, details: rest > 0 ? [...details.slice(0, maxDetails), `…외 ${rest}건`] : details };
}

/** `webkitdirectory`는 `선택한폴더/…` 형태로, 파일만 고르면 이름만 준다. */
const pathOf = (file: File) => (file.webkitRelativePath || file.name).replaceAll("\\", "/");

type Candidate = { path: string; root: string; file: File; revision: number };

/** 선택한 폴더(첫 조각) 아래에 엔진 작업 폴더의 `kit/`·`compositions/`가 끼어 있는가. */
const isEngineWorkPath = (path: string) => path.split("/").slice(1, -1).some((segment) => segment === "kit" || segment === "compositions");

function findManifest(byPath: ReadonlyMap<string, File>): Candidate | LocalResultFolderOutcome {
  const results: Candidate[] = [];
  const plain: Candidate[] = [];
  for (const [path, file] of byPath) {
    const match = resultFile.exec(path);
    if (match) results.push({ path, root: path.slice(0, match.index + match[1].length), file, revision: Number(match[2]) });
    else if ((path === "manifest.json" || path.endsWith("/manifest.json")) && !isEngineWorkPath(path)) {
      plain.push({ path, root: path.slice(0, -"manifest.json".length), file, revision: 0 });
    }
  }

  const depth = (candidate: Candidate) => candidate.root.split("/").length;
  const shallowest = Math.min(...plain.map(depth));
  const candidates = results.length ? results : plain.filter((candidate) => depth(candidate) === shallowest);
  if (!candidates.length) {
    if ([...byPath.keys()].some(isEngineWorkPath)) {
      return fail("이 작업 폴더에는 아직 engine/results 결과 파일이 없어요. 엔진에서 manifest를 한 번 조회한 뒤 다시 선택해 주세요.");
    }
    return fail("manifest.json을 찾지 못했어요. 작업 폴더(engine/results/result-<n>.json) 또는 manifest.json이 있는 폴더를 골라 주세요.");
  }
  if (new Set(candidates.map((candidate) => candidate.root)).size > 1) {
    return fail("결과가 여러 개 있어요. 작업 폴더 하나만 골라 주세요.", candidates.map((candidate) => candidate.path));
  }
  return candidates.reduce((latest, candidate) => (candidate.revision > latest.revision ? candidate : latest));
}

async function sha256Hex(bytes: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function readLocalResultFolder(selected: readonly File[]): Promise<LocalResultFolderOutcome> {
  // Web Crypto는 보안 컨텍스트에서만 있다(LAN IP의 http로 열면 없다).
  if (!globalThis.crypto?.subtle) return fail("localhost 또는 HTTPS 환경에서 열어 주세요.");
  const byPath = new Map(selected.map((file) => [pathOf(file), file]));
  const found = findManifest(byPath);
  if ("ok" in found) return found;
  if (found.file.size > maxManifestBytes) return fail(`${found.path}가 너무 커요(5MB 초과).`);

  let raw: unknown;
  try {
    raw = JSON.parse(await found.file.text());
  } catch {
    return fail(`${found.path}를 JSON으로 읽지 못했어요.`);
  }
  const parsed = parseEngineResultManifest(raw);
  if (!parsed.ok) return fail(`${found.path}가 manifest v1 형식과 맞지 않아요.`, parsed.issues);
  const { manifest } = parsed;
  if (found.revision && manifest.revision !== found.revision) {
    return fail(`${found.path}의 파일 번호와 본문 revision(${manifest.revision})이 달라요.`);
  }

  const assetByPath = new Map(manifest.assets.map((asset) => [asset.path, asset]));
  const required = new Set([
    ...listSlotAssetPaths(manifest, "ios"),
    ...listSlotAssetPaths(manifest, "android"),
    ...listBubbleMaterialPaths(manifest),
    ...(manifest.backgroundCandidates ?? []).flatMap((candidate) => (candidate.status === "ready" && candidate.assetPath ? [candidate.assetPath] : [])),
  ]);

  const missing = [...required].filter((path) => !byPath.has(found.root + path));
  if (missing.length) return fail(`manifest가 가리키는 파일 ${missing.length}개가 폴더에 없어요.`, missing);

  const files = new Map<string, Blob>();
  const changed: string[] = [];
  for (const path of required) {
    const file = byPath.get(found.root + path)!;
    const asset = assetByPath.get(path);
    // 엔진과 같은 규칙: 매니페스트와 다른 바이트는 쓰지 않는다. 크기가 다르면 읽지 않는다.
    if (asset && file.size !== asset.bytes) { changed.push(path); continue; }
    const bytes = await file.arrayBuffer();
    if (asset && (await sha256Hex(bytes)) !== asset.sha256) changed.push(path);
    files.set(path, new Blob([bytes], { type: asset?.mediaType ?? "image/png" }));
  }
  if (changed.length) return fail(`파일 ${changed.length}개의 내용이 manifest의 크기·sha-256과 달라요.`, changed);

  return { ok: true, manifest, files, manifestPath: found.path };
}
