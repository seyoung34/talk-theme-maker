import type { PreviewScreenId } from "@/lib/theme/systemTemplates/previewScreenData";
import type { ThemePlatform } from "@/lib/theme/types";

/**
 * `/template` 모달의 폰을 `/edit`의 폰 자리까지 이어 주는 전환. 화면에는 `PhoneTransitionHost`(루트 레이아웃)가 그린다.
 *
 * 보던 폰의 시각 복제본을 화면에 붙들어 두고, 편집기 폰이 준비되면 그 자리로 옮긴 뒤 치운다. 순수한 장식이라
 * 언제 취소해도 이동·복원·저장에는 영향이 없다. 준비 데이터의 인계는 `templateStartHandoff`가 따로 맡는다.
 */
export type PhoneTransitionState = "idle" | "holding" | "measured" | "moving" | "revealed" | "disposed";

/** 출발한 장면. 도착한 폰이 같은 장면인지 편집기가 판단한다. */
export type PhoneTransitionOrigin = { screenId?: PreviewScreenId; platform: ThemePlatform };

export const phoneTransitionTiming = {
  desktopMs: 340,
  mobileMs: 280,
  /** 같은 장면을 교차 표시하는 마지막 구간. */
  sameSceneFadeMs: 80,
  /** 다른 장면은 착지한 뒤에 바꾼다. */
  otherSceneFadeMs: 120,
  noticeMs: 400,
  /** 이보다 늦으면 이동하지 않고 제자리에서 바꾼다. */
  lateMs: 1_500,
  expireMs: 3_000,
} as const;

const easing = "cubic-bezier(.22,1,.36,1)";
const stateAttribute = "data-phone-transition";
const lateAttribute = "data-phone-transition-late";
const sourceAttribute = "data-phone-transition-source";
const editorPath = "/edit";

type Box = { left: number; top: number; width: number; height: number };

type Run = {
  state: Exclude<PhoneTransitionState, "idle">;
  origin: PhoneTransitionOrigin;
  source: HTMLElement;
  from: Box;
  /** 도착 위치에 놓이는 상자. 이동은 이 상자의 transform 하나로 한다. */
  box: HTMLElement;
  phone: HTMLElement;
  viewportWidth: number;
  late: boolean;
  onAbandoned?: () => void;
  target?: HTMLElement;
  to?: Box;
  sameScene: boolean;
  retargeted: boolean;
  motionEndsAt: number;
  animations: Animation[];
  observer?: ResizeObserver;
  revealTimer?: ReturnType<typeof setTimeout>;
  timers: Set<ReturnType<typeof setTimeout>>;
  listeners: AbortController;
};

let host: { layer: HTMLElement; status: HTMLElement } | null = null;
let run: Run | null = null;

export const getPhoneTransitionState = (): PhoneTransitionState => run?.state ?? "idle";

/** `0`이면 전환 자체를, `still`이면 이동만 끈다(제자리에서 바로 바꾼다). 그 밖에는 켠다. */
function readMode(): "on" | "still" | "off" {
  const value = process.env.NEXT_PUBLIC_PHONE_TRANSITION?.trim();
  return value === "0" ? "off" : value === "still" ? "still" : "on";
}

/** 호스트가 자기 레이어를 등록한다. 돌려준 함수로 해제하면 진행 중인 전환도 정리한다. */
export function attachPhoneTransitionHost(layer: HTMLElement, status: HTMLElement): () => void {
  const attached = { layer, status };
  host = attached;
  // 뒤로 가기 캐시에서 되살아난 문서에 숨긴 폰이 남지 않게 한다.
  const onPageShow = (event: PageTransitionEvent) => {
    if (!event.persisted) return;
    cancelPhoneTransition();
    for (const element of document.querySelectorAll(`[${sourceAttribute}]`)) element.removeAttribute(sourceAttribute);
  };
  window.addEventListener("pageshow", onPageShow);
  return () => {
    window.removeEventListener("pageshow", onPageShow);
    cancelPhoneTransition();
    if (host === attached) host = null;
  };
}

/**
 * 보던 폰을 그대로 붙들고 원본을 숨긴다. `router.push` 직전에 부른다.
 * 복제할 수 없으면 `false`를 돌려주고 아무것도 바꾸지 않는다. 호출부는 결과와 관계없이 이동한다.
 */
export function beginPhoneTransition({ frame, screenId, onAbandoned }: {
  frame: HTMLElement | null;
  screenId?: PreviewScreenId;
  /** 편집기에 닿기 전에 뒤로 갔다. 아직 쓰지 않은 시작 요청을 거둘 때 쓴다. */
  onAbandoned?: () => void;
}): boolean {
  cancelPhoneTransition();
  if (!host || !frame?.isConnected || readMode() === "off" || document.visibilityState === "hidden") return false;
  const from = readBox(frame);
  if (!from) return false;
  const phone = clonePhone(frame, from);
  if (!phone) return false;

  const box = document.createElement("div");
  box.setAttribute("data-phone-transition-box", "");
  box.append(phone);
  placeBox(box, from);
  const current: Run = {
    state: "holding",
    origin: { screenId, platform: frame.dataset.previewFrame as ThemePlatform },
    source: frame, from, box, phone, onAbandoned,
    viewportWidth: window.innerWidth,
    late: false, sameScene: false, retargeted: false, motionEndsAt: 0,
    animations: [], timers: new Set(), listeners: new AbortController(),
  };
  run = current;
  host.layer.append(box);
  // 스크롤 위치는 문서에 붙은 뒤에야 옮길 수 있다.
  copyScroll(frame, phone);
  frame.setAttribute(sourceAttribute, "");
  setState(current, "holding");

  const options = { signal: current.listeners.signal };
  window.addEventListener("popstate", () => {
    if (window.location.pathname !== editorPath) abandon(current);
    dispose(current);
  }, options);
  window.addEventListener("pagehide", () => dispose(current), options);
  window.addEventListener("resize", () => handleResize(current), options);
  window.visualViewport?.addEventListener("resize", () => handleResize(current), options);

  later(current, phoneTransitionTiming.noticeMs, () => showNotice(current));
  later(current, phoneTransitionTiming.lateMs, () => {
    if (current.state !== "holding") return;
    current.late = true;
    document.documentElement.setAttribute(lateAttribute, "");
  });
  // 도착해 움직이는 중이어도 이 기한을 넘겨 편집기를 가리지 않는다.
  later(current, phoneTransitionTiming.expireMs, () => dispose(current));
  return true;
}

/** 편집기 폰이 준비됐다. 전환 중이 아니면 아무 일도 하지 않는다. */
export function arrivePhoneTransition(frame: HTMLElement, isSameScene: (origin: PhoneTransitionOrigin) => boolean): void {
  const current = run;
  if (!current || current.state !== "holding") return;
  const to = readBox(frame);
  if (!frame.isConnected || !to) {
    dispose(current);
    return;
  }
  current.target = frame;
  current.sameScene = isSameScene(current.origin);
  setState(current, "measured");
  hideNotice();

  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (current.late || reducedMotion || readMode() === "still" || typeof current.box.animate !== "function") {
    swap(current);
    return;
  }
  if (typeof ResizeObserver === "function") {
    current.observer = new ResizeObserver(() => handleResize(current));
    current.observer.observe(frame);
  }
  const duration = window.matchMedia("(min-width: 1024px)").matches ? phoneTransitionTiming.desktopMs : phoneTransitionTiming.mobileMs;
  move(current, current.from, to, duration);
}

/** 진행 중이면 즉시 정리한다. 이동·이력에는 손대지 않는다. */
export function cancelPhoneTransition(): void {
  if (run) dispose(run);
}

/** 도착할 폰이 준비 신호를 보내지 못하고 끝났다. 레이아웃이 바뀌어 다시 마운트되는 중이면 새 폰을 기다린다. */
export function handlePhoneTransitionUnsettled(reason: "timeout" | "cancelled"): void {
  if (!run || (reason === "cancelled" && run.state === "holding")) return;
  dispose(run);
}

/** 경로가 바뀌었다. 편집기가 아니면 도착할 폰이 없다. */
export function handlePhoneTransitionRoute(pathname: string): void {
  if (run && pathname !== editorPath) dispose(run);
}

/** 도착 상자 `to`에 놓은 폰을 `start` 자리에 보이게 하는 transform. 비율이 1% 넘게 다르면 균일 배율로 가운데를 맞춘다. */
export function flipTransform(start: Box, to: Box): string {
  const scaleX = start.width / to.width;
  const uniform = isRatioOff(start, to);
  const scaleY = uniform ? scaleX : start.height / to.height;
  const top = uniform ? start.top + (start.height - to.height * scaleX) / 2 : start.top;
  return `translate(${start.left - to.left}px, ${top - to.top}px) scale(${scaleX}, ${scaleY})`;
}

function isRatioOff(a: Box, b: Box) {
  return Math.abs((a.width / a.height) / (b.width / b.height) - 1) > 0.01;
}

function move(current: Run, start: Box, to: Box, duration: number) {
  current.to = to;
  current.motionEndsAt = performance.now() + duration;
  placeBox(current.box, to);
  // 내용은 출발 크기로 배치된 채 배율만 바뀐다. 도착 크기로 다시 배치하면 글자 줄바꿈이 달라진다.
  const { from, phone, box } = current;
  const scale = to.width / from.width;
  if (isRatioOff(from, to)) {
    phone.style.transform = `translateY(${(to.height - from.height * scale) / 2}px) scale(${scale})`;
    box.style.overflow = "hidden";
  } else {
    phone.style.transform = `scale(${scale}, ${to.height / from.height})`;
  }
  const motion = box.animate([{ transform: flipTransform(start, to) }, { transform: "translate(0px, 0px) scale(1, 1)" }], { duration, easing, fill: "both" });
  current.animations.push(motion);
  setState(current, "moving");
  if (current.sameScene) revealNearEnd(current, motion, Math.max(0, duration - phoneTransitionTiming.sameSceneFadeMs));
  else motion.onfinish = () => reveal(current, phoneTransitionTiming.otherSceneFadeMs);
}

/** 메인 스레드가 바쁘면 이동이 타이머보다 늦게 시작한다. 이동 자체의 시계로 확인해 덜 도착한 폰을 겹치지 않는다. */
function revealNearEnd(current: Run, motion: Animation, at: number) {
  const remaining = at - Number(motion.currentTime ?? 0);
  if (remaining <= 0) {
    reveal(current, phoneTransitionTiming.sameSceneFadeMs);
    return;
  }
  current.revealTimer = later(current, Math.max(4, remaining), () => revealNearEnd(current, motion, at));
}

/** 실제 폰을 아래에 먼저 보인 뒤 복제본만 투명하게 한다. 둘 다 반투명해져 배경이 비치는 순간이 없다. */
function reveal(current: Run, fadeMs: number) {
  if (run !== current || current.state !== "moving") return;
  setState(current, "revealed");
  const fade = current.phone.animate([{ opacity: 1 }, { opacity: 0 }], { duration: fadeMs, fill: "both" });
  current.animations.push(fade);
  fade.onfinish = () => complete(current);
}

/** 이동 없이 같은 프레임에서 바꾼다. */
function swap(current: Run) {
  setState(current, "revealed");
  complete(current);
}

function complete(current: Run) {
  if (run !== current) return;
  const entry = current.target?.closest<HTMLElement>("[data-editor-entry]");
  dispose(current);
  focusHeading(entry);
}

function dispose(current: Run) {
  if (run !== current) return;
  run = null;
  clearTimers(current);
  current.listeners.abort();
  current.observer?.disconnect();
  for (const animation of current.animations) {
    animation.onfinish = null;
    animation.cancel();
  }
  current.box.remove();
  current.source.removeAttribute(sourceAttribute);
  // 표식이 사라지면 이미 떠 있는 편집기의 등장 효과가 그때 시작된다. 이번에 연 편집기에서는 계속 꺼 둔다.
  for (const entry of document.querySelectorAll<HTMLElement>("[data-editor-entry]")) entry.style.animation = "none";
  document.documentElement.removeAttribute(stateAttribute);
  document.documentElement.removeAttribute(lateAttribute);
  hideNotice();
  current.state = "disposed";
  mark("disposed");
}

function abandon(current: Run) {
  if (current.state === "holding") current.onAbandoned?.();
}

function handleResize(current: Run) {
  if (run !== current) return;
  if (current.state === "holding") {
    // 주소창이 접히면 높이만 바뀐다. 폭이 바뀌면(회전 등) 붙들고 있는 자리가 더는 맞지 않는다.
    if (window.innerWidth !== current.viewportWidth) dispose(current);
    return;
  }
  if (!current.target || !current.to) return;
  const to = current.target.isConnected ? readBox(current.target) : null;
  if (!to) {
    dispose(current);
    return;
  }
  const last = current.to;
  if ((["left", "top", "width", "height"] as const).every((key) => Math.abs(to[key] - last[key]) <= 0.5)) return;
  // 한 번만 다시 겨눈다. 또 움직이거나 이미 실제 폰을 보이는 중이면 바로 바꾼다.
  const start = readBox(current.box);
  if (current.retargeted || current.state !== "moving" || !start) {
    swap(current);
    return;
  }
  current.retargeted = true;
  const remaining = Math.max(phoneTransitionTiming.otherSceneFadeMs, current.motionEndsAt - performance.now());
  clearTimeout(current.revealTimer);
  for (const animation of current.animations) {
    animation.onfinish = null;
    animation.cancel();
  }
  current.animations = [];
  move(current, start, to, remaining);
}

function setState(current: Run, state: Run["state"]) {
  current.state = state;
  document.documentElement.setAttribute(stateAttribute, state);
  mark(state);
}

/** 전환 측정용 기록(`performance` 항목). 사용자 데이터는 담지 않는다. */
function mark(state: Run["state"]) {
  performance.mark(`tt-phone-transition-${state}`);
}

function later(current: Run, delay: number, action: () => void) {
  const timer = setTimeout(() => {
    current.timers.delete(timer);
    if (run === current) action();
  }, delay);
  current.timers.add(timer);
  return timer;
}

function clearTimers(current: Run) {
  for (const timer of current.timers) clearTimeout(timer);
  current.timers.clear();
}

function showNotice(current: Run) {
  if (!host || current.state !== "holding") return;
  const { left, top, width, height } = current.from;
  host.status.style.left = `${left + width / 2}px`;
  host.status.style.top = `${Math.min(top + height + 12, window.innerHeight - 48)}px`;
  host.status.textContent = "편집기를 준비하고 있어요";
}

function hideNotice() {
  if (host) host.status.textContent = "";
}

/** 모달과 함께 사라진 포커스를 편집기 제목으로 옮긴다. 이미 다른 곳에 있거나 대화상자가 떠 있으면 두지 않는다. */
function focusHeading(entry: HTMLElement | null | undefined) {
  const focused = document.activeElement;
  if ((focused && focused !== document.body) || document.querySelector('[role="dialog"], [role="alertdialog"]')) return;
  const heading = entry?.querySelector<HTMLElement>("h1");
  if (!heading) return;
  heading.tabIndex = -1;
  heading.focus({ preventScroll: true });
}

function readBox(element: HTMLElement): Box | null {
  const { left, top, width, height } = element.getBoundingClientRect();
  return width > 0 && height > 0 ? { left, top, width, height } : null;
}

function placeBox(element: HTMLElement, box: Box) {
  for (const key of ["left", "top", "width", "height"] as const) element.style[key] = `${box[key]}px`;
}

// 모달 안에서 물려받던 글자 스타일. 복제본은 `body` 바로 아래에 놓이므로 값을 고정한다.
const inheritedProperties = ["color", "font-family", "font-size", "font-weight", "font-style", "letter-spacing", "text-align", "word-break", "overflow-wrap", "white-space"];

/** 폰의 시각 복제본. 아직 받지 못한 이미지나 복사할 수 없는 캔버스가 있으면 `null`이다. */
function clonePhone(frame: HTMLElement, box: Box): HTMLElement | null {
  const images = [...frame.querySelectorAll("img")];
  if (images.some((image) => !image.complete || image.naturalWidth === 0)) return null;
  const clone = frame.cloneNode(true) as HTMLElement;
  const canvases = [...clone.querySelectorAll("canvas")];
  try {
    // cloneNode는 캔버스의 그림을 옮기지 않는다. 픽셀을 읽지 않으므로 다른 출처의 이미지가 섞여도 된다.
    for (const [index, source] of [...frame.querySelectorAll("canvas")].entries()) {
      if (!source.width || !source.height) continue;
      const context = canvases[index].getContext("2d");
      if (!context) return null;
      context.drawImage(source, 0, 0);
    }
  } catch (error) {
    console.warn("Phone transition could not copy the preview; navigating without it.", error);
    return null;
  }
  for (const element of [clone, ...clone.querySelectorAll<HTMLElement>("*")]) {
    for (const name of ["id", "name", "for", "autofocus", "tabindex", "role", "aria-live", "data-preview-frame"]) element.removeAttribute(name);
  }
  for (const image of clone.querySelectorAll("img")) {
    image.loading = "eager";
    image.decoding = "sync";
  }
  const style = getComputedStyle(frame);
  for (const property of inheritedProperties) clone.style.setProperty(property, style.getPropertyValue(property));
  // 계산값은 px이라 그대로 물려주면 작은 글자의 줄 간격까지 커진다. 글자 크기에 대한 배수로 되돌린다.
  const lineHeight = Number.parseFloat(style.lineHeight) / Number.parseFloat(style.fontSize);
  clone.style.lineHeight = Number.isFinite(lineHeight) ? String(lineHeight) : "normal";
  // 껍데기 치수는 폭 310px 폰 기준이다(PreviewPhoneFrame).
  clone.style.setProperty("--phone-unit", `${box.width / 310}px`);
  clone.style.width = `${box.width}px`;
  clone.style.height = `${box.height}px`;
  clone.style.maxWidth = "none";
  clone.style.maxHeight = "none";
  clone.style.transformOrigin = "0 0";
  clone.setAttribute("data-phone-transition-phone", "");
  return clone;
}

function copyScroll(frame: HTMLElement, clone: HTMLElement) {
  const copies = clone.querySelectorAll("*");
  for (const [index, element] of [...frame.querySelectorAll("*")].entries()) {
    if (element.scrollTop) copies[index].scrollTop = element.scrollTop;
    if (element.scrollLeft) copies[index].scrollLeft = element.scrollLeft;
  }
}
