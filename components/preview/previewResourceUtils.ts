import { acquireSharedImageUrl, releaseSharedImageUrl, loadSharedImage } from "@/lib/theme/preview/sharedImageCache";
import { resolveDisplaySource } from "@/lib/theme/project/uploadEntrySource";
import { useEffect, useRef, useState } from "react";
import type { ThemeProjectAnalysis, ThemeProjectFile } from "@/lib/theme/project/types";
import { isAndroidNinePatchSourceName } from "@/lib/theme/sourceImage";
import type { ThemeResourceRole } from "@/lib/theme/types";


export function previewRoleFilesSignature(files: Partial<Record<ThemeResourceRole, ThemeProjectFile>>) {
  return Object.entries(files)
    .sort(([leftRole], [rightRole]) => leftRole.localeCompare(rightRole))
    .map(([role, file]) => [role, file?.sourceUrl, file?.previewUrl, file?.previewName, file?.file?.name, file?.file?.size, file?.file?.lastModified].join(":"))
    .join("|");
}

export function findResourceIdByPath(analysis: ThemeProjectAnalysis, path?: string) {
  if (!path) return undefined;
  return analysis.resources.find((resource) => resource.filePath === path)?.id;
}

export function findBestFile(analysis: ThemeProjectAnalysis, role: ThemeResourceRole) {
  const candidates = analysis.resources
    .filter((resource) => resource.role === role && resource.filePath)
    .map((resource) => analysis.files.find((file) => file.path === resource.filePath))
    /**
     * 그릴 수 있는 것의 기준은 **바이트 또는 URL이 하나라도 있는가**다.
     *
     * `previewUrl`을 빠뜨리면 catalog 참조로 저장된 슬롯이 통째로 사라진다. 그 항목은 바이트를
     * 내려받지 않는 것이 목적이라 `file`이 없고, 업로드를 고른 상태라 `sourceUrl`도 없다. 남는
     * 것은 서명된 `previewUrl` 하나뿐인데, 여기서 걸러 내면 화면에 빈 자리가 남는다. 실제로
     * 시스템 템플릿을 catalog 참조로 바꾼 뒤 탭 아이콘이 전부 비었다.
     *
     * `imageUrlForThemeFile`은 이미 `previewUrl`을 우선 사용하므로, 후보 판정만 맞추면 된다.
     * 업로드 항목의 같은 판정은 `canRenderUploadEntry`가 한다 — 기준을 둘로 나누지 않는다.
     */
    .filter((file): file is ThemeProjectFile => Boolean(file?.file || file?.sourceUrl || file?.previewUrl));

  return (
    candidates.find((file) => file.path.includes("mipmap-xxxhdpi")) ??
    candidates.find((file) => file.path.includes("drawable-xxhdpi") && file.name.includes("_01_")) ??
    candidates.find((file) => file.name.includes("@3x") && file.name.includes("01")) ??
    candidates.find((file) => file.name.includes("@3x")) ??
    candidates.find((file) => file.name.includes("01")) ??
    candidates.find((file) => !file.name.endsWith(".9.png")) ??
    candidates[0]
  );
}

export function getThemeFileSourceName(file: ThemeProjectFile) {
  // v2-ext: object and data URLs have no filename. Use the registered artwork name for format detection.
  const url = file.sourceUrl;
  return file.file?.name ?? (url && !/^(blob|data):/i.test(url) ? url : file.name);
}

export async function imageUrlForThemeFile(
  file: ThemeProjectFile,
  stripNinePatch = isAndroidNinePatchSourceName(getThemeFileSourceName(file)),
) {
  const source = resolveDisplaySource(file);
  const previewIsNinePatch = file.previewUrl
    ? isAndroidNinePatchSourceName(file.previewName ?? file.previewUrl)
    : stripNinePatch;
  if (source.kind === "file") return imageUrlForPreview(source.file, previewIsNinePatch);
  if (source.kind === "url") {
    if (!previewIsNinePatch) return source.url;
    return stripNinePatchUrl(source.url);
  }
  return "";
}

const strippedFilePreviews = new WeakMap<File, Promise<string>>();

/** Object URLs returned here must be released through releaseSharedImageUrl. */
export async function imageUrlForPreview(file: File, stripNinePatch: boolean) {
  if (!stripNinePatch) return acquireSharedImageUrl(file);
  const cached = strippedFilePreviews.get(file);
  if (cached) return cached;
  const pending = readFileAsDataUrl(file).then(stripNinePatchUrl);
  strippedFilePreviews.set(file, pending);
  void pending.catch(() => strippedFilePreviews.delete(file));
  return pending;
}

async function stripNinePatchUrl(dataUrlOrUrl: string) {
  const image = await loadCrossOriginImage(dataUrlOrUrl);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, image.naturalWidth - 2);
  canvas.height = Math.max(1, image.naturalHeight - 2);
  const ctx = canvas.getContext("2d");
  if (!ctx) return dataUrlOrUrl;
  ctx.drawImage(image, 1, 1, canvas.width, canvas.height, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/png");
}

// 나인패치 파싱은 바이트만 있으면 된다. data URL로 바꾸면 base64 인코딩 비용과
// 33% 큰 문자열이 따라붙는데, 여기서 받은 blob은 그대로 createImageBitmap에 넘길 수 있다.
export async function blobForThemeFile(file: ThemeProjectFile): Promise<Blob | null> {
  if (file.file) return file.file;
  if (!file.sourceUrl) return null;
  const response = await fetch(file.sourceUrl);
  if (!response.ok) return null;
  return response.blob();
}

export async function blobForThemePreview(file: ThemeProjectFile): Promise<Blob | null> {
  if (file.previewUrl) {
    // 미리보기 타일의 no-cors 캐시 항목을 재사용하면 blob 변환이 실패할 수 있다.
    // `reload`로 캐시를 건너뛰어 받아 오고, 그 응답으로 캐시 항목을 교체한다.
    const response = await fetch(file.previewUrl, { cache: "reload", mode: "cors" });
    if (!response.ok) return null;
    return response.blob();
  }
  return blobForThemeFile(file);
}

/**
 * 이 래퍼가 가리킬 수 있는 **모든** 주소. 캐시 키의 재료다.
 *
 * 우선순위로 하나만 고르면 안 된다. 소비처마다 읽는 순서가 다르기 때문이다 —
 * `imageUrlForThemeFile`과 `blobForThemePreview`는 `previewUrl`을 먼저 읽고,
 * 팔레트 추출은 원본을 먼저 읽는다. 키가 한쪽 우선순위만 따르면, 다른 우선순위를 쓰는
 * 소비처에서 화면은 새 이미지인데 캐시는 옛 이미지의 파싱 결과나 색을 계속 내준다.
 * 전부 담으면 "무엇을 읽든 그 주소가 바뀌면 키도 바뀐다"가 보장된다.
 *
 * catalog 참조로만 저장된 항목은 `file`도 `sourceUrl`도 없어서, `previewUrl`을 빼면 같은
 * 슬롯의 서로 다른 이미지가 통째로 같은 키가 된다 — `size`도 0으로 같아 구분할 것이 없다.
 *
 * 서명 URL은 재발급될 때마다 쿼리가 바뀌므로 경로만 본다 — 쿼리까지 넣으면 같은 바이트를
 * 재발급 때마다 다시 파싱한다. 이 저장소의 에셋은 수정할 때마다 revision UUID가 들어간 새
 * 경로를 받고 미리보기는 content-addressed라, 같은 경로에 다른 바이트가 오지 않는다.
 * 같은 경로를 덮어쓰는 저장 경로가 생기면 이 전제를 다시 봐야 한다.
 */
export function themeFileRemoteIdentity(file: ThemeProjectFile) {
  const remotes = [file.sourceUrl, file.previewUrl].map((url) => url?.split("?")[0] ?? "");
  return remotes.some(Boolean) ? remotes.join("|") : "";
}

// 파싱 결과 캐시용 키. 바이트와 주소를 모두 담는다 — 위와 같은 이유로 둘 중 하나만 고르지 않는다.
export function themeFileCacheKey(file: ThemeProjectFile) {
  return `${file.path}:${file.name}:${file.size}:${file.file?.lastModified ?? ""}:${themeFileRemoteIdentity(file)}`;
}

export function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

/**
 * 원격 이미지를 **픽셀을 읽을 수 있는 상태로** 불러온다.
 *
 * `crossOrigin`을 지정하지 않고 다른 도메인의 이미지를 캔버스에 그리면 캔버스가 오염돼
 * `getImageData`와 `toDataURL`이 SecurityError로 막힌다. 바이트를 들고 있을 때는 드러나지
 * 않는다 — blob이나 data URL은 오염시키지 않기 때문이다. catalog 참조 슬롯은 바이트 대신
 * 서명된 원격 URL만 들고 있어서 이 경로를 그대로 탄다. 실제로 시스템 템플릿을 catalog
 * 참조로 바꾼 뒤 채팅방 헤더 글자색 판정이 "canvas has been tainted"로 실패했다.
 *
 * `thumbnail.ts`와 `previewCanvas.ts`가 이미 쓰는 규칙과 같다. blob·data URL에서는 무시되고,
 * 같은 출처에서도 무해하다.
 */
export function loadCrossOriginImage(src: string): Promise<HTMLImageElement> {
  return loadSharedImage(src);
}

type PreviewRoleUrlEntry = { key: string; url: string; owned: boolean };

/** role 하나의 URL을 다시 만들어야 하는지 가르는 키. 이미지 원본·나인패치 처리 방식이 같으면 같다. */
function previewRoleUrlKey(file: ThemeProjectFile, stripNinePatch: boolean | undefined) {
  return `${themeFileCacheKey(file)}|${file.previewName ?? ""}|${stripNinePatch === undefined ? "auto" : stripNinePatch ? "strip" : "keep"}`;
}

/**
 * 프리뷰 화면이 쓰는 role별 이미지 URL.
 *
 * role 단위로 캐시한다. 파일이 바뀐 role만 다시 만들고(`Promise.all` 병렬) 나머지 URL은 그대로 쓰므로,
 * role 하나를 바꿔도 다른 role의 이미지가 깜박이지 않는다. 우리가 만든 blob URL은 더 이상 쓰지 않을 때만
 * revoke하고, 원격 URL은 빌린 주소라 건드리지 않는다.
 *
 * @param stripNinePatch `undefined`면 파일 이름으로 판별한다(`imageUrlForThemeFile` 기본 동작).
 */
export function usePreviewRoleUrls<R extends ThemeResourceRole>(
  files: Partial<Record<R, ThemeProjectFile>>,
  options: { stripNinePatch?: boolean } = {},
): Partial<Record<R, string>> {
  return usePreviewRoleUrlState(files, options).urls;
}

/** `usePreviewRoleUrls`와 같고, 지금 파일들의 URL이 모두 정해졌는지(실패한 role 포함) 함께 돌려준다. */
export function usePreviewRoleUrlState<R extends ThemeResourceRole>(
  files: Partial<Record<R, ThemeProjectFile>>,
  options: { stripNinePatch?: boolean } = {},
): { urls: Partial<Record<R, string>>; settled: boolean } {
  const { stripNinePatch } = options;
  const keys = (Object.entries(files) as Array<[R, ThemeProjectFile | undefined]>)
    .filter((entry): entry is [R, ThemeProjectFile] => Boolean(entry[1]))
    .map(([role, file]) => [role, previewRoleUrlKey(file, stripNinePatch)] as const)
    .sort(([left], [right]) => left.localeCompare(right));
  const signature = keys.map(([role, key]) => `${role}=${key}`).join("|");

  const filesRef = useRef(files);
  filesRef.current = files;
  const entriesRef = useRef(new Map<R, PreviewRoleUrlEntry>());
  const retiredRef = useRef<string[]>([]);
  const [urls, setUrls] = useState<Partial<Record<R, string>>>({});
  const [settledSignature, setSettledSignature] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const previous = entriesRef.current;
    const next = new Map<R, PreviewRoleUrlEntry>();
    const pending: Array<{ role: R; file: ThemeProjectFile; key: string }> = [];
    for (const [role, file] of Object.entries(filesRef.current) as Array<[R, ThemeProjectFile | undefined]>) {
      if (!file) continue;
      const key = previewRoleUrlKey(file, stripNinePatch);
      const cached = previous.get(role);
      if (cached?.key === key) next.set(role, cached);
      else pending.push({ role, file, key });
    }

    void Promise.all(pending.map(async ({ role, file, key }) => {
      try {
        const url = await imageUrlForThemeFile(file, stripNinePatch);
        const source = resolveDisplaySource(file);
        const stripped = file.previewUrl
          ? isAndroidNinePatchSourceName(file.previewName ?? file.previewUrl)
          : stripNinePatch ?? isAndroidNinePatchSourceName(getThemeFileSourceName(file));
        return { role, entry: { key, url, owned: source.kind === "file" && !stripped && Boolean(url) } satisfies PreviewRoleUrlEntry };
      } catch {
        // 한 role의 로딩 실패가 나머지 role의 갱신을 막지 않는다. 그 role은 이미지 없이 그려진다.
        return null;
      }
    })).then((loaded) => {
      const created = loaded.filter((item): item is { role: R; entry: PreviewRoleUrlEntry } => item !== null);
      if (cancelled) {
        // 더 새 요청이 이 결과를 대체했다. 아직 아무도 쓰지 않은 blob URL만 정리한다.
        for (const { entry } of created) if (entry.owned) releaseSharedImageUrl(entry.url);
        return;
      }
      for (const { role, entry } of created) next.set(role, entry);
      const kept = new Set(next.values());
      for (const entry of previous.values()) if (!kept.has(entry) && entry.owned) retiredRef.current.push(entry.url);
      entriesRef.current = next;
      setUrls(Object.fromEntries([...next].map(([role, entry]) => [role, entry.url])) as Partial<Record<R, string>>);
      setSettledSignature(signature);
    });

    return () => { cancelled = true; };
    // files는 ref로 읽는다. signature가 같으면 이미지 입력이 같다.
  }, [signature, stripNinePatch]);

  // 새 URL이 화면에 반영된 뒤에 이전 blob URL을 해제한다.
  useEffect(() => {
    retiredRef.current.splice(0).forEach((url) => releaseSharedImageUrl(url));
  }, [urls]);

  useEffect(() => () => {
    for (const entry of entriesRef.current.values()) if (entry.owned) releaseSharedImageUrl(entry.url);
    retiredRef.current.splice(0).forEach((url) => releaseSharedImageUrl(url));
    entriesRef.current = new Map();
  }, []);

  return { urls, settled: settledSignature === signature };
}
