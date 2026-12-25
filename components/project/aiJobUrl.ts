/** `/edit?aiJob=<엔진 작업 ID>`: 서버에 저장된 AI 결과를 새 작업으로 연다. */
export function aiJobEditPath(jobId: string) {
  return `/edit?aiJob=${encodeURIComponent(jobId)}`;
}

export function readUrlAiJobId() {
  return new URL(window.location.href).searchParams.get("aiJob") || null;
}

/** 다 쓴 `?aiJob`을 주소에서 지운다. 남기면 새로고침할 때 AI 원본을 다시 열려고 한다. */
export function clearUrlAiJobId() {
  const url = new URL(window.location.href);
  if (!url.searchParams.has("aiJob")) return;
  url.searchParams.delete("aiJob");
  window.history.replaceState(window.history.state, "", url);
}
