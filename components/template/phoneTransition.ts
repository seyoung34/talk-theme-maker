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
  desktopMs: 460,
  mobileMs: 400,
  /** 착지한 뒤 실제 폰으로 바꾸는 시간. 같은 장면이면 거의 보이지 않는다. */
  sameSceneFadeMs: 80,
  otherSceneFadeMs: 160,
  noticeMs: 400,
  /** 편집기가 막 떠서 바쁜 프레임이 지나가기를 기다리는 최대 시간. */
  settleMs: 300,
  /** 이동이 끝나지 않을 때(탭이 가려짐 등) 이동 시간에 더해 기다리는 여유. */
  moveGraceMs: 1_000,
  /** `/edit`가 열리지 않으면 이 시간에 모달을 돌려준다. */
  expireMs: 3_000,
  /** `/edit`가 열렸으면 준비되는 동안 이 폰이 로딩 표시를 대신한다. 반대 플랫폼 variant를 기다리는 시간(8초)보다 길다. */
  editorExpireMs: 12_000,
} as const;

/** 천천히 출발해 천천히 멈춘다. 처음이 가파른 곡선은 첫 몇 프레임에 거리의 절반을 건너뛰어 끊겨 보인다. */
const easing = "cubic-bezier(.4,0,.2,1)";
/** 이미 움직이던 폰을 다시 겨눌 때. 멈췄다 출발하지 않게 바로 이어 감속한다. */
const retargetEasing = "cubic-bezier(.2,.6,.3,1)";
/** 이보다 짧은 프레임이 이어지면 메인 스레드가 한가해진 것으로 본다. */
const quietFrameMs = 34;
const quietFrames = 2;
/** 막에 가려진 화면으로 가면 안 되는 입력. */
const blockedEvents = ["pointerdown", "mousedown", "touchstart", "click", "dblclick", "contextmenu", "wheel", "keydown"] as const;
const stateAttribute = "data-phone-transition";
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
  /** 떠나는 화면·로딩 화면·막 뜬 편집기를 가리는 편집기 배경색 막. 폰이 움직이는 동안 걷힌다. */
  scrim: HTMLElement;
  viewportWidth: number;
  /** 경로가 `/edit`로 바뀌었다. */
  onEditor: boolean;
  target?: HTMLElement;
  to?: Box;
  sameScene: boolean;
  retargeted: boolean;
  motionEndsAt: number;
  settleFrame: number;
  animations: Animation[];
  observer?: ResizeObserver;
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
export function beginPhoneTransition({ frame, screenId }: {
  frame: HTMLElement | null;
  screenId?: PreviewScreenId;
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
  const scrim = document.createElement("div");
  scrim.setAttribute("data-phone-transition-scrim", "");
  const current: Run = {
    state: "holding",
    origin: { screenId, platform: frame.dataset.previewFrame as ThemePlatform },
    source: frame, from, box, phone, scrim,
    viewportWidth: window.innerWidth,
    onEditor: false,
    sameScene: false, retargeted: false, motionEndsAt: 0, settleFrame: 0,
    animations: [], timers: new Set(), listeners: new AbortController(),
  };
  run = current;
  host.layer.append(scrim, box);
  // 스크롤 위치는 문서에 붙은 뒤에야 옮길 수 있다.
  copyScroll(frame, phone);
  frame.setAttribute(sourceAttribute, "");
  setState(current, "holding");

  const options = { signal: current.listeners.signal };
  for (const type of blockedEvents) window.addEventListener(type, (event) => blockHiddenInput(current, event), { ...options, capture: true, passive: false });
  window.addEventListener("popstate", () => dispose(current), options);
  window.addEventListener("pagehide", () => dispose(current), options);
  window.addEventListener("resize", () => handleResize(current), options);
  window.visualViewport?.addEventListener("resize", () => handleResize(current), options);

  later(current, phoneTransitionTiming.noticeMs, () => showNotice(current));
  later(current, phoneTransitionTiming.expireMs, () => {
    if (!current.onEditor) dispose(current);
  });
  later(current, phoneTransitionTiming.editorExpireMs, () => dispose(current));
  return true;
}

/**
 * 막이 화면을 덮고 있는 동안에는 보이지 않는 버튼이 눌리거나 포커스를 받지 않게 한다. 막이 걷히기 시작하면(`moving`) 다시 받는다.
 * 레이어는 `inert`라 요소로는 막을 수 없어 문서 맨 앞에서 삼킨다. 새로 고침 같은 브라우저 단축키의 기본 동작은 남긴다.
 */
function blockHiddenInput(current: Run, event: Event) {
  if (current.state !== "holding" && current.state !== "measured") return;
  event.stopImmediatePropagation();
  const shortcut = event instanceof KeyboardEvent && (event.ctrlKey || event.metaKey || event.altKey || /^F\d+$/.test(event.key));
  if (!shortcut && event.cancelable) event.preventDefault();
}

/** 편집기 폰이 준비됐다. 전환 중이 아니면 아무 일도 하지 않는다. */
export function arrivePhoneTransition(frame: HTMLElement, isSameScene: (origin: PhoneTransitionOrigin) => boolean): void {
  const current = run;
  if (!current || current.state !== "holding") return;
  if (!frame.isConnected || !readBox(frame)) {
    dispose(current);
    return;
  }
  current.target = frame;
  current.sameScene = isSameScene(current.origin);
  setState(current, "measured");
  hideNotice();

  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reducedMotion || readMode() === "still" || typeof current.box.animate !== "function") {
    swap(current);
    return;
  }
  if (typeof ResizeObserver === "function") {
    current.observer = new ResizeObserver(() => handleResize(current));
    current.observer.observe(frame);
  }
  const duration = window.matchMedia("(min-width: 1024px)").matches ? phoneTransitionTiming.desktopMs : phoneTransitionTiming.mobileMs;
  // 도착했으니 기다리는 기한은 끝났다. 이제부터는 이동이 끝나지 않는 경우만 막는다.
  clearTimers(current);
  later(current, phoneTransitionTiming.settleMs + duration + phoneTransitionTiming.moveGraceMs, () => dispose(current));
  whenQuiet(current, () => {
    const to = frame.isConnected ? readBox(frame) : null;
    if (to) move(current, current.from, to, duration, easing);
    else dispose(current);
  });
}

/**
 * 준비 신호 직후에는 편집기의 남은 작업(색 분석·자동 저장 기준선 등)이 몰려 첫 프레임들이 밀린다. 그때 출발하면
 * 폰이 멈춰 있다가 건너뛴 자리에 나타난다. 붙들고 있는 폰은 그대로 보이므로 조용해진 뒤에 출발한다.
 */
function whenQuiet(current: Run, action: () => void) {
  const giveUpAt = performance.now() + phoneTransitionTiming.settleMs;
  let previous = performance.now();
  let quiet = 0;
  const tick = () => {
    if (run !== current) return;
    const now = performance.now();
    quiet = now - previous <= quietFrameMs ? quiet + 1 : 0;
    previous = now;
    if (quiet >= quietFrames || now >= giveUpAt) action();
    else current.settleFrame = requestAnimationFrame(tick);
  };
  current.settleFrame = requestAnimationFrame(tick);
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

/** 경로가 바뀌었다. 편집기가 아니면 도착할 폰이 없다. 편집기면 준비가 끝날 때까지 붙들어 로딩 화면을 대신한다. */
export function handlePhoneTransitionRoute(pathname: string): void {
  if (!run) return;
  if (pathname === editorPath) run.onEditor = true;
  else dispose(run);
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

function move(current: Run, start: Box, to: Box, duration: number, curve: string) {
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
  const motion = box.animate([{ transform: flipTransform(start, to) }, { transform: "translate(0px, 0px) scale(1, 1)" }], { duration, easing: curve, fill: "both" });
  current.animations.push(motion);
  setState(current, "moving");
  // 완전히 착지한 뒤에 바꾼다. 움직이는 도중에 겹치면 두 폰이 어긋나 떨려 보인다.
  motion.onfinish = () => reveal(current, current.sameScene ? phoneTransitionTiming.sameSceneFadeMs : phoneTransitionTiming.otherSceneFadeMs);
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
  cancelAnimationFrame(current.settleFrame);
  current.listeners.abort();
  current.observer?.disconnect();
  for (const animation of current.animations) {
    animation.onfinish = null;
    animation.cancel();
  }
  current.box.remove();
  current.scrim.remove();
  current.source.removeAttribute(sourceAttribute);
  // 표식이 사라지면 이미 떠 있는 편집기의 등장 효과가 그때 시작된다. 이번에 연 편집기에서는 계속 꺼 둔다.
  for (const entry of document.querySelectorAll<HTMLElement>("[data-editor-entry]")) entry.style.animation = "none";
  document.documentElement.removeAttribute(stateAttribute);
  hideNotice();
  current.state = "disposed";
  mark("disposed");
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
  for (const animation of current.animations) {
    animation.onfinish = null;
    animation.cancel();
  }
  current.animations = [];
  move(current, start, to, remaining, retargetEasing);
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
