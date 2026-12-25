/**
 * 시작을 누른 뒤 편집기에 닿기 전에 떠났는지 지켜본다. 폰 전환(`phoneTransition`)이 먼저 끝나거나 아예 없었어도
 * 이동은 계속 대기 중일 수 있어 수명을 따로 둔다. 항상 마지막 시작 1건만 본다.
 *
 * 떠났으면 `onAbandon`을 한 번 부른다. 편집기가 이미 가져간 요청인지는 부르는 쪽이 요청 ID로 가린다.
 */
const editorPath = "/edit";

let abandonCurrent: (() => void) | null = null;
let stopCurrent: (() => void) | null = null;

/** Navigation API 가운데 쓰는 부분. 지원하지 않는 브라우저에서는 없다. */
type NavigateEventLike = Event & { destination: { url: string }; downloadRequest?: string | null };

export function watchStartAbandon(onAbandon: () => void): () => void {
  stopCurrent?.();
  const listeners = new AbortController();
  const stop = () => {
    listeners.abort();
    if (stopCurrent === stop) stopCurrent = abandonCurrent = null;
  };
  const abandon = () => {
    stop();
    onAbandon();
  };
  stopCurrent = stop;
  abandonCurrent = abandon;

  const options = { signal: listeners.signal };
  // 같은 문서 안에서 뒤로 갔다. 라우터는 대기 중이던 이동을 버린다.
  window.addEventListener("popstate", () => {
    if (window.location.pathname !== editorPath) abandon();
  }, options);

  // 문서를 떠날 때는 목적지를 알고, 그곳이 편집기가 아닐 때만 거둔다. 라우터가 `/edit`를 전체 새로고침으로
  // 여는 경우(배포 직후 등)에는 새 문서가 이 요청을 읽어야 한다.
  let destination: string | undefined;
  const navigation = (window as { navigation?: EventTarget }).navigation;
  navigation?.addEventListener("navigate", (event) => {
    const { destination: next, downloadRequest } = event as NavigateEventLike;
    if (downloadRequest == null) destination = next.url;
  }, options);
  window.addEventListener("pagehide", () => {
    if (destination && !isEditor(destination)) abandon();
  }, options);
  return stop;
}

/** 경로가 바뀌었다. 편집기가 아닌 곳에 닿았으면 그 시작은 끝난 것이다. */
export function handleStartRoute(pathname: string): void {
  if (pathname !== editorPath) abandonCurrent?.();
}

function isEditor(url: string) {
  const { origin, pathname } = new URL(url, window.location.href);
  return origin === window.location.origin && pathname === editorPath;
}
