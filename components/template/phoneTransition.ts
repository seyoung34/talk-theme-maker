import type { PreviewScreenId } from "@/lib/theme/systemTemplates/previewScreenData";
import type { ThemePlatform } from "@/lib/theme/types";

/**
 * `/template` 모달의 폰을 `/edit`의 폰 자리까지 이어 주는 전환. 화면에는 `PhoneTransitionHost`(루트 레이아웃)가 그린다.
 *
 * 누르는 즉시 보던 폰의 시각 복제본이 편집기 준비 화면(`EditorSkeleton`)의 폰 자리로 떠난다. 편집기 폰이 준비되면 실제 자리로
 * 오차를 보정하고, 준비 화면을 걷은 뒤 실제 폰으로 바꾼다. 순수한 장식이라 언제 취소해도 이동·복원·저장에는 영향이 없다. 준비 데이터의 인계는 `templateStartHandoff`가 따로 맡는다.
 */
/** `flying` 이동 중 → `waiting` 착지해 편집기를 기다림 → `arriving` 편집기가 준비돼 준비 화면을 걷는 중(아직 이동 중일 수 있다) → `revealed` 실제 폰으로 교체. */
export type PhoneTransitionState = "idle" | "flying" | "waiting" | "arriving" | "revealed" | "disposed";

/** 출발한 장면. 도착한 폰이 같은 장면인지 편집기가 판단한다. */
export type PhoneTransitionOrigin = { screenId?: PreviewScreenId; platform: ThemePlatform };

export const phoneTransitionTiming = {
  desktopMs: 620,
  mobileMs: 580,
  /** 착지한 자리와 실제 폰의 자리가 다를 때 맞추는 최소 시간. */
  correctMs: 180,
  /** 편집기가 준비된 뒤 준비 화면을 걷는 시간. */
  skeletonFadeMs: 240,
  /** 착지한 뒤 실제 폰으로 바꾸는 시간. 같은 장면이면 거의 보이지 않는다. */
  sameSceneFadeMs: 80,
  otherSceneFadeMs: 160,
  /** 착지하고도 준비가 이어질 때 알린다. */
  noticeMs: 800,
  /** 편집기가 막 떠서 바쁜 프레임이 지나가기를 기다리는 최대 시간. */
  settleMs: 300,
  /** 이동이 끝나지 않을 때(탭이 가려짐 등) 이동 시간에 더해 기다리는 여유. */
  moveGraceMs: 1_000,
  /** `/edit`가 열리지 않으면 이 시간에 모달을 돌려준다. */
  expireMs: 3_000,
  /** `/edit`가 열렸으면 준비되는 동안 이 폰과 준비 화면이 로딩 표시를 대신한다. 반대 플랫폼 variant를 기다리는 시간(8초)보다 길다. */
  editorExpireMs: 12_000,
} as const;

/** 누르자마자 움직이되 이동이 시간 전체에 고르게 퍼진다. 더 급한 곡선은 앞쪽 200ms에 다 가 버리고 준비 화면만 남는다. */
const easing = "cubic-bezier(.33,1,.68,1)";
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
  /** 떠나는 화면·막 뜬 편집기를 가리는 준비 화면. 편집기가 준비되면 걷힌다. */
  scrim: HTMLElement;
  viewportWidth: number;
  /** 경로가 `/edit`로 바뀌었다. */
  onEditor: boolean;
  /** 준비 화면에서 폰이 놓일 자리. 편집기 폰이 준비되기 전의 목적지다. */
  slot: HTMLElement | null;
  target?: HTMLElement;
  /** 목적지. 자리를 미리 알 수 없었으면 편집기가 준비될 때까지 없다. */
  to?: Box;
  sameScene: boolean;
  retargeted: boolean;
  motionEndsAt: number;
  settleFrame: number;
  flight?: Animation;
  /** 준비 화면이 다 걷혔다. */
  cleared: boolean;
  fades: Animation[];
  observer?: ResizeObserver;
  timers: Set<ReturnType<typeof setTimeout>>;
  listeners: AbortController;
};

let host: { layer: HTMLElement; status: HTMLElement; getSkeleton: () => Element | null } | null = null;
let run: Run | null = null;

export const getPhoneTransitionState = (): PhoneTransitionState => run?.state ?? "idle";

/** `0`이면 전환 자체를, `still`이면 이동만 끈다(제자리에서 바로 바꾼다). 그 밖에는 켠다. */
function readMode(): "on" | "still" | "off" {
  const value = process.env.NEXT_PUBLIC_PHONE_TRANSITION?.trim();
  return value === "0" ? "off" : value === "still" ? "still" : "on";
}

/** 호스트가 자기 레이어를 등록한다. 돌려준 함수로 해제하면 진행 중인 전환도 정리한다. */
export function attachPhoneTransitionHost(layer: HTMLElement, status: HTMLElement, getSkeleton: () => Element | null = () => null): () => void {
  const attached = { layer, status, getSkeleton };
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
 * 보던 폰을 복제해 편집기 자리로 바로 떠나보내고 원본을 숨긴다. `router.push` 직전에 부른다.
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
  const skeleton = host.getSkeleton();
  if (skeleton) scrim.append(skeleton.cloneNode(true));
  const current: Run = {
    state: "waiting",
    origin: { screenId, platform: frame.dataset.previewFrame as ThemePlatform },
    source: frame, from, box, phone, scrim,
    viewportWidth: window.innerWidth,
    onEditor: false, slot: null,
    sameScene: false, retargeted: false, motionEndsAt: 0, settleFrame: 0,
    cleared: false, fades: [], timers: new Set(), listeners: new AbortController(),
  };
  run = current;
  host.layer.append(scrim, box);
  // 스크롤 위치는 문서에 붙은 뒤에야 옮길 수 있다.
  copyScroll(frame, phone);
  frame.setAttribute(sourceAttribute, "");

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

  // 데스크톱·모바일 자리가 함께 들어 있고 하나만 보인다. 표식을 달기 전후로 자리는 같다.
  current.slot = [...scrim.querySelectorAll<HTMLElement>("[data-editor-skeleton-phone]")].find((slot) => readBox(slot)) ?? null;
  const to = current.slot && readBox(current.slot);
  if (to && canMove(current)) fly(current, from, to, flightMs(), easing);
  else {
    if (to) place(current, to);
    setState(current, "waiting");
  }
  return true;
}

/** 움직임 줄이기에서는 날아가지 않고 준비 화면의 자리에 바로 놓는다. */
function canMove(current: Run) {
  return !window.matchMedia("(prefers-reduced-motion: reduce)").matches && readMode() !== "still" && typeof current.box.animate === "function";
}

const flightMs = () => window.matchMedia("(min-width: 1024px)").matches ? phoneTransitionTiming.desktopMs : phoneTransitionTiming.mobileMs;

/**
 * 준비 화면이 덮고 있는 동안에는 보이지 않는 버튼이 눌리거나 포커스를 받지 않게 한다. 걷히기 시작하면(`arriving`) 다시 받는다.
 * 레이어는 `inert`라 요소로는 막을 수 없어 문서 맨 앞에서 삼킨다. 새로 고침 같은 브라우저 단축키의 기본 동작은 남긴다.
 */
function blockHiddenInput(current: Run, event: Event) {
  if (current.state !== "flying" && current.state !== "waiting") return;
  event.stopImmediatePropagation();
  const shortcut = event instanceof KeyboardEvent && (event.ctrlKey || event.metaKey || event.altKey || /^F\d+$/.test(event.key));
  if (!shortcut && event.cancelable) event.preventDefault();
}

/** 편집기 폰이 준비됐다. 전환 중이 아니면 아무 일도 하지 않는다. */
export function arrivePhoneTransition(frame: HTMLElement, isSameScene: (origin: PhoneTransitionOrigin) => boolean): void {
  const current = run;
  if (!current || current.target) return;
  if (!frame.isConnected || !readBox(frame)) {
    dispose(current);
    return;
  }
  current.target = frame;
  current.sameScene = isSameScene(current.origin);
  hideNotice();

  if (!canMove(current)) {
    swap(current);
    return;
  }
  if (typeof ResizeObserver === "function") {
    current.observer = new ResizeObserver(() => handleResize(current));
    current.observer.observe(frame);
  }
  // 도착했으니 기다리는 기한은 끝났다. 이제부터는 이동이 끝나지 않는 경우만 막는다.
  clearTimers(current);
  later(current, phoneTransitionTiming.settleMs + flightMs() + phoneTransitionTiming.skeletonFadeMs + phoneTransitionTiming.moveGraceMs, () => dispose(current));
  whenQuiet(current, () => settle(current, frame));
}

/** 준비 화면을 걷으면서, 실제 폰의 자리가 예상과 다르면 지금 보이는 자리에서 이어서 맞춘다. */
function settle(current: Run, frame: HTMLElement) {
  const to = frame.isConnected ? readBox(frame) : null;
  const start = readBox(current.box);
  if (!to || !start) {
    dispose(current);
    return;
  }
  setState(current, "arriving");
  const clear = current.scrim.animate([{ opacity: getComputedStyle(current.scrim).opacity || 1 }, { opacity: 0 }], { duration: phoneTransitionTiming.skeletonFadeMs, easing: "ease-out", fill: "both" });
  current.fades.push(clear);
  clear.onfinish = () => {
    current.cleared = true;
    revealWhenLanded(current);
  };
  if (!current.to) fly(current, start, to, flightMs(), easing);
  else if (!isSameBox(current.to, to)) fly(current, start, to, Math.max(phoneTransitionTiming.correctMs, current.motionEndsAt - performance.now()), retargetEasing);
}

/**
 * 준비 신호 직후에는 편집기의 남은 작업(색 분석·자동 저장 기준선 등)이 몰려 첫 프레임들이 밀린다. 그때 보정과 교체를
 * 시작하면 중간을 건너뛴다. 폰과 준비 화면은 그대로 보이므로 조용해진 뒤에 시작한다.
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
  if (!run || (reason === "cancelled" && !run.target)) return;
  dispose(run);
}

/** 경로가 바뀌었다. 편집기가 아니면 도착할 폰이 없다. 편집기면 준비가 끝날 때까지 준비 화면을 유지한다. */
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

/** 폰을 `to` 자리에 놓는다. */
function place(current: Run, to: Box) {
  current.to = to;
  placeBox(current.box, to);
  // 내용은 출발 크기로 배치된 채 배율만 바뀐다. 도착 크기로 다시 배치하면 글자 줄바꿈이 달라진다.
  const { from, phone, box } = current;
  const scale = to.width / from.width;
  if (isRatioOff(from, to)) {
    phone.style.transform = `translateY(${(to.height - from.height * scale) / 2}px) scale(${scale})`;
    box.style.overflow = "hidden";
  } else {
    phone.style.transform = `scale(${scale}, ${to.height / from.height})`;
    box.style.overflow = "";
  }
}

/** `start` 자리에서 `to` 자리로 옮긴다. 진행 중이던 이동은 대신한다. */
function fly(current: Run, start: Box, to: Box, duration: number, curve: string) {
  stop(current.flight);
  place(current, to);
  current.motionEndsAt = performance.now() + duration;
  const flight = current.box.animate([{ transform: flipTransform(start, to) }, { transform: "translate(0px, 0px) scale(1, 1)" }], { duration, easing: curve, fill: "both" });
  current.flight = flight;
  if (current.state !== "arriving") setState(current, "flying");
  flight.onfinish = () => {
    current.flight = undefined;
    if (current.state === "flying") setState(current, "waiting");
    else revealWhenLanded(current);
  };
}

/** 완전히 착지하고 준비 화면도 걷힌 뒤에 바꾼다. 움직이는 도중에 겹치면 두 폰이 어긋나 떨려 보인다. */
function revealWhenLanded(current: Run) {
  if (current.flight || !current.cleared) return;
  reveal(current, current.sameScene ? phoneTransitionTiming.sameSceneFadeMs : phoneTransitionTiming.otherSceneFadeMs);
}

function stop(animation: Animation | undefined) {
  if (!animation) return;
  animation.onfinish = null;
  animation.cancel();
}

/** 실제 폰을 아래에 먼저 보인 뒤 복제본만 투명하게 한다. 둘 다 반투명해져 배경이 비치는 순간이 없다. */
function reveal(current: Run, fadeMs: number) {
  if (run !== current || current.state !== "arriving") return;
  setState(current, "revealed");
  const fade = current.phone.animate([{ opacity: 1 }, { opacity: 0 }], { duration: fadeMs, fill: "both" });
  current.fades.push(fade);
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
  for (const animation of [current.flight, ...current.fades]) stop(animation);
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
  if (current.state === "flying" || current.state === "waiting") {
    // 주소창이 접히면 높이만 바뀐다. 폭이 바뀌면(회전 등) 떠난 화면과 준비 화면의 배치가 함께 달라져 이을 수 없다.
    if (window.innerWidth !== current.viewportWidth) {
      dispose(current);
      return;
    }
    // 실제 폰이 도착했으면 `settle`이 최신 자리를 읽는다.
    const slot = current.target ? null : current.slot && readBox(current.slot);
    const start = readBox(current.box);
    if (!slot || !start || !current.to || isSameBox(current.to, slot)) return;
    if (canMove(current)) fly(current, start, slot, Math.max(phoneTransitionTiming.correctMs, current.motionEndsAt - performance.now()), retargetEasing);
    else place(current, slot);
    return;
  }
  if (!current.target || !current.to) return;
  const to = current.target.isConnected ? readBox(current.target) : null;
  if (!to) {
    dispose(current);
    return;
  }
  if (isSameBox(current.to, to)) return;
  // 한 번만 다시 겨눈다. 또 움직이거나 이미 실제 폰을 보이는 중이면 바로 바꾼다.
  const start = readBox(current.box);
  if (current.retargeted || current.state !== "arriving" || !start) {
    swap(current);
    return;
  }
  current.retargeted = true;
  fly(current, start, to, Math.max(phoneTransitionTiming.correctMs, current.motionEndsAt - performance.now()), retargetEasing);
}

const isSameBox = (a: Box, b: Box) => (["left", "top", "width", "height"] as const).every((key) => Math.abs(a[key] - b[key]) <= 0.5);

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
  if (host && !current.target) host.status.textContent = "편집기를 준비하고 있어요";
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

/** 이보다 넓게 차지하는 이미지가 비어 있으면 빈 폰이 날아가는 것처럼 보인다. */
const coverAreaRatio = 0.25;

/** 폰의 시각 복제본. 화면을 채우는 이미지를 받지 못했거나 복사할 수 없는 캔버스가 있으면 `null`이다. */
function clonePhone(frame: HTMLElement, box: Box): HTMLElement | null {
  const images = [...frame.querySelectorAll("img")];
  const isMissing = (image: HTMLImageElement) => !image.complete || image.naturalWidth === 0;
  const isCover = (image: HTMLImageElement) => {
    const { width, height } = image.getBoundingClientRect();
    return width * height >= box.width * box.height * coverAreaRatio;
  };
  if (images.some((image) => isMissing(image) && isCover(image))) return null;
  const clone = frame.cloneNode(true) as HTMLElement;
  // 아이콘이나 프로필 하나를 못 받았다고 전환을 버리지 않는다. 그 자리만 비워 둔다.
  const copies = clone.querySelectorAll("img");
  images.forEach((image, index) => { if (isMissing(image)) copies[index].style.visibility = "hidden"; });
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
