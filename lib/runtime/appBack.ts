/**
 * Android 뒤로가기가 화면 이동보다 먼저 닫아야 할 것들의 스택.
 *
 * Radix 창은 Esc 처리를 이미 갖고 있어(닫으면 안 되는 동안 막는 것까지) 그 경로를 그대로 쓰고,
 * 직접 만든 창과 편집 시트만 여기에 등록한다. 웹에서는 아무도 부르지 않는다.
 */
type BackHandler = () => void;

const handlers: BackHandler[] = [];

export function pushBackHandler(handler: BackHandler): () => void {
  handlers.push(handler);
  return () => {
    const index = handlers.lastIndexOf(handler);
    if (index >= 0) handlers.splice(index, 1);
  };
}

/** 가장 위에 열린 것 하나를 처리한다. 처리할 것이 있었으면(저장 중이라 닫지 않았어도) true. */
export function dismissTopLayer(): boolean {
  if (typeof document !== "undefined" && document.querySelector('[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]')) {
    // bubbles를 끄면 Radix가 듣는 document에서 끝난다. window에서 Esc를 듣는 아래쪽 시트까지 함께 닫히지 않는다.
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", cancelable: true }));
    return true;
  }
  const top = handlers.at(-1);
  if (!top) return false;
  top();
  return true;
}
