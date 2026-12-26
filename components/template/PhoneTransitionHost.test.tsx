// @vitest-environment happy-dom
import { act, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import GlobalRouteError from "@/app/error";
import PhoneTransitionHost from "@/components/template/PhoneTransitionHost";
import { arrivePhoneTransition, beginPhoneTransition, cancelPhoneTransition, flipTransform, getPhoneTransitionState, handlePhoneTransitionUnsettled } from "@/components/template/phoneTransition";
import { watchStartAbandon } from "@/components/template/startAbandonWatch";
import { discardPendingTemplateStart, takeTemplateStartPayload } from "@/components/project/editorSession";
import { templateStartStorageKey } from "@/lib/theme/templates";

let pathname = "/template";
vi.mock("next/navigation", () => ({ usePathname: () => pathname }));

type FakeAnimation = { keyframes: Keyframe[]; options: KeyframeAnimationOptions; onfinish: (() => void) | null; readonly currentTime: number; cancel: ReturnType<typeof vi.fn> };
let animations: FakeAnimation[] = [];
let reducedMotion = false;
/** 준비 화면의 폰 자리. `null`이면 자리를 미리 알 수 없다. */
let slotRect: DOMRect | null = null;
const editorRect = new DOMRect(900, 100, 332, 720);
const root = document.documentElement;
const layer = () => document.querySelector<HTMLElement>(".tt-phone-transition-layer")!;
const box = () => layer().querySelector<HTMLElement>("[data-phone-transition-box]");
const scrim = () => layer().querySelector<HTMLElement>("[data-phone-transition-scrim]");
const status = () => document.querySelector(".tt-phone-transition-status")!.textContent;
const same = () => true;

function phone(rect: DOMRect, parent: HTMLElement = document.body) {
  const frame = document.createElement("div");
  frame.setAttribute("data-preview-frame", "android");
  frame.innerHTML = `<div data-preview-screen><button id="dup" tabindex="0">친구</button><canvas width="20" height="10"></canvas></div>`;
  frame.getBoundingClientRect = () => rect;
  parent.append(frame);
  return frame;
}

function editor(rect = editorRect) {
  const entry = document.createElement("div");
  entry.setAttribute("data-editor-entry", "");
  entry.innerHTML = "<h1>내 테마</h1>";
  document.body.append(entry);
  return { entry, frame: phone(rect, entry) };
}

const drawImage = vi.fn();
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance", "requestAnimationFrame", "cancelAnimationFrame"] });
  pathname = "/template";
  animations = [];
  reducedMotion = false;
  slotRect = editorRect;
  // happy-dom은 배치를 계산하지 않는다. 준비 화면의 자리와, 스타일로 놓은 상자의 자리만 흉내 낸다.
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
    if (this.hasAttribute("data-editor-skeleton-phone")) return slotRect ?? new DOMRect();
    const { left, top, width, height } = this.style;
    return this.hasAttribute("data-phone-transition-box") ? new DOMRect(parseFloat(left), parseFloat(top), parseFloat(width), parseFloat(height)) : new DOMRect();
  });
  drawImage.mockReset();
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation((() => ({ drawImage })) as never);
  vi.spyOn(window, "matchMedia").mockImplementation((query) => ({ matches: query.includes("reduced-motion") ? reducedMotion : true }) as MediaQueryList);
  HTMLElement.prototype.animate = function (keyframes: Keyframe[], options: KeyframeAnimationOptions) {
    const startedAt = performance.now();
    const animation: FakeAnimation = { keyframes, options, onfinish: null, get currentTime() { return Math.max(0, performance.now() - startedAt); }, cancel: vi.fn() };
    animations.push(animation);
    return animation as unknown as Animation;
  } as never;
});
afterEach(() => {
  cancelPhoneTransition();
  document.body.innerHTML = "";
  delete (HTMLElement.prototype as Partial<HTMLElement>).animate;
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

/** 준비 신호 뒤 조용한 프레임 두 번. */
const settle = () => vi.advanceTimersByTime(48);
const land = () => { vi.advanceTimersByTime(620); animations[0].onfinish!(); };
const modalRect = new DOMRect(595, 150, 249, 540);
function start(options: Partial<Parameters<typeof beginPhoneTransition>[0]> = {}) {
  const view = render(<PhoneTransitionHost />);
  const source = phone(modalRect);
  return { view, source, started: beginPhoneTransition({ frame: source, screenId: "friends", ...options }) };
}
function expectClean(source?: HTMLElement) {
  expect(getPhoneTransitionState()).toBe("idle");
  expect(layer().childElementCount).toBe(0);
  expect(status()).toBe("");
  expect(root.getAttributeNames().filter((name) => name.startsWith("data-phone-transition"))).toEqual([]);
  if (source) expect(source.hasAttribute("data-phone-transition-source")).toBe(false);
  expect(vi.getTimerCount()).toBe(0);
}

describe("PhoneTransitionHost", () => {
  it("같은 자리에 격리된 복제본을 두고 원본만 숨긴다", () => {
    const { source, started } = start();
    expect(started).toBe(true);
    expect(getPhoneTransitionState()).toBe("flying");
    expect(layer().getAttribute("aria-hidden")).toBe("true");
    expect(layer().hasAttribute("inert")).toBe(true);
    expect(box()!.querySelector<HTMLElement>("[data-phone-transition-phone]")!.style).toMatchObject({ width: "249px", height: "540px" });
    expect(box()!.textContent).toBe("친구");
    expect(box()!.querySelector("[id], [tabindex], [data-preview-frame]")).toBeNull();
    expect(drawImage).toHaveBeenCalledWith(source.querySelector("canvas"), 0, 0);
    expect(source.hasAttribute("data-phone-transition-source")).toBe(true);
    expect(source.querySelector("#dup")).not.toBeNull();
  });

  it.each([
    ["아직 받지 못한 화면 이미지", (source: HTMLElement) => { const image = document.createElement("img"); Object.defineProperty(image, "complete", { value: false }); image.getBoundingClientRect = () => modalRect; source.append(image); }],
    ["받지 못한 화면 이미지", (source: HTMLElement) => { const image = document.createElement("img"); Object.defineProperties(image, { complete: { value: true }, naturalWidth: { value: 0 } }); image.getBoundingClientRect = () => modalRect; source.append(image); }],
    ["복사할 수 없는 캔버스", () => { vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValue(null); }],
  ])("%s가 있으면 가짜 폰을 만들지 않는다", (_name, spoil) => {
    render(<PhoneTransitionHost />);
    const source = phone(modalRect);
    spoil(source);
    expect(beginPhoneTransition({ frame: source })).toBe(false);
    expectClean(source);
  });

  it("아이콘 하나를 받지 못했으면 그 자리만 비우고 떠난다", () => {
    render(<PhoneTransitionHost />);
    const source = phone(modalRect);
    const image = document.createElement("img");
    Object.defineProperties(image, { complete: { value: true }, naturalWidth: { value: 0 } });
    image.getBoundingClientRect = () => new DOMRect(600, 600, 20, 20);
    source.append(image);
    expect(beginPhoneTransition({ frame: source })).toBe(true);
    expect(box()!.querySelector("img")!.style.visibility).toBe("hidden");
    expect(image.style.visibility).toBe("");
  });

  it("누르는 즉시 편집기 준비 화면의 폰 자리로 떠난다", () => {
    start();
    expect(getPhoneTransitionState()).toBe("flying");
    expect(animations).toHaveLength(1);
    expect(animations[0].options).toMatchObject({ duration: 620, easing: "cubic-bezier(.33,1,.68,1)" });
    expect(animations[0].keyframes[0].transform).toBe(flipTransform(modalRect, editorRect));
    expect(box()!.style).toMatchObject({ left: "900px", top: "100px", width: "332px", height: "720px" });
    expect(scrim()!.querySelector("[data-editor-skeleton]")).not.toBeNull();
    land();
    expect(getPhoneTransitionState()).toBe("waiting");
  });

  it("착지한 뒤 편집기가 준비되면 준비 화면을 걷고 나서 실제 폰으로 바꾼다", () => {
    const { source } = start();
    land();
    const { entry, frame } = editor();
    arrivePhoneTransition(frame, (origin) => origin.screenId === "friends" && origin.platform === "android");
    expect(getPhoneTransitionState()).toBe("waiting");
    settle();
    expect(getPhoneTransitionState()).toBe("arriving");
    // 자리가 같으면 다시 움직이지 않는다. 두 번째는 준비 화면이 걷히는 것이다.
    expect(animations).toHaveLength(2);
    expect(animations[1].options.duration).toBe(240);
    animations[1].onfinish!();
    expect(getPhoneTransitionState()).toBe("revealed");
    expect(animations[2].options.duration).toBe(80);
    animations[2].onfinish!();
    expectClean(source);
    // 표식을 떼어도 편집기 등장 효과가 뒤늦게 시작되지 않는다.
    expect(entry.style.animation).toContain("none");
    expect(document.activeElement).toBe(entry.querySelector("h1"));
  });

  it("이동 중에 편집기가 준비되면 준비 화면만 먼저 걷고, 착지한 뒤에 바꾼다", () => {
    start();
    arrivePhoneTransition(editor().frame, same);
    settle();
    expect(getPhoneTransitionState()).toBe("arriving");
    expect(animations[0].cancel).not.toHaveBeenCalled();
    animations[1].onfinish!();
    expect(getPhoneTransitionState()).toBe("arriving");
    animations[0].onfinish!();
    expect(getPhoneTransitionState()).toBe("revealed");
  });

  it("실제 자리가 예상과 다르면 보이는 자리에서 이어서 맞춘 뒤에 바꾼다", () => {
    start();
    land();
    const actual = new DOMRect(904, 96, 332, 720);
    arrivePhoneTransition(editor(actual).frame, same);
    settle();
    expect(animations).toHaveLength(3);
    expect(animations[2].options.duration).toBe(180);
    expect(animations[2].keyframes[0].transform).toBe(flipTransform(editorRect, actual));
    animations[1].onfinish!();
    expect(getPhoneTransitionState()).toBe("arriving");
    animations[2].onfinish!();
    expect(getPhoneTransitionState()).toBe("revealed");
  });

  it("자리를 미리 알 수 없으면 제자리에서 기다렸다가 편집기 자리로 옮긴다", () => {
    slotRect = null;
    start();
    expect(getPhoneTransitionState()).toBe("waiting");
    expect(box()!.style.left).toBe("595px");
    arrivePhoneTransition(editor().frame, same);
    settle();
    expect(animations[1].options.duration).toBe(620);
    expect(animations[1].keyframes[0].transform).toBe(flipTransform(modalRect, editorRect));
  });

  it("밀린 프레임이 있으면 지나간 뒤 최신 자리로 맞추고, 계속 바빠도 300ms 안에는 시작한다", () => {
    let frameCallback: FrameRequestCallback | undefined;
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => { frameCallback = callback; return 1; });
    const frameAfter = (ms: number) => { vi.advanceTimersByTime(ms); frameCallback!(0); };
    start();
    const { frame } = editor();
    arrivePhoneTransition(frame, same);
    frameAfter(16);
    frameAfter(120);
    frame.getBoundingClientRect = () => new DOMRect(880, 90, 332, 720);
    frameAfter(16);
    expect(getPhoneTransitionState()).toBe("flying");
    frameAfter(16);
    expect(getPhoneTransitionState()).toBe("arriving");
    expect(box()!.style.left).toBe("880px");
    cancelPhoneTransition();

    beginPhoneTransition({ frame: phone(modalRect) });
    arrivePhoneTransition(frame, same);
    for (let elapsed = 0; elapsed < 300; elapsed += 60) frameAfter(60);
    expect(getPhoneTransitionState()).toBe("arriving");
  });

  it("이동이 끝나지 않으면 기한 뒤에 치운다", () => {
    const { source } = start();
    arrivePhoneTransition(editor().frame, same);
    settle();
    vi.advanceTimersByTime(2_200);
    expectClean(source);
  });

  it("다른 장면이면 착지한 뒤 160ms로 바꾸고, 대화상자가 있으면 포커스를 옮기지 않는다", () => {
    start({ screenId: "profile" });
    const { entry, frame } = editor();
    const dialog = document.createElement("div");
    dialog.setAttribute("role", "dialog");
    document.body.append(dialog);
    arrivePhoneTransition(frame, () => false);
    settle();
    animations[1].onfinish!();
    animations[0].onfinish!();
    expect(animations[2].options.duration).toBe(160);
    animations[2].onfinish!();
    expectClean();
    expect(document.activeElement).not.toBe(entry.querySelector("h1"));
  });

  it.each([
    ["움직임 줄이기", () => { reducedMotion = true; }],
    ["still 플래그", () => vi.stubEnv("NEXT_PUBLIC_PHONE_TRANSITION", "still")],
    ["Web Animations 미지원", () => { HTMLElement.prototype.animate = undefined as never; }],
  ])("%s이면 이동 없이 준비 화면의 자리에 놓고 바로 바꾼다", (_name, arrange) => {
    arrange();
    const { source } = start();
    expect(getPhoneTransitionState()).toBe("waiting");
    expect(box()!.style.left).toBe("900px");
    arrivePhoneTransition(editor().frame, same);
    expect(animations).toHaveLength(0);
    expectClean(source);
  });

  it("플래그가 0이면 복제본을 만들지 않는다", () => {
    vi.stubEnv("NEXT_PUBLIC_PHONE_TRANSITION", "0");
    const { source, started } = start();
    expect(started).toBe(false);
    expectClean(source);
  });

  it("이동이 열리지 않으면 800ms에 안내하고 3초에 치운다", () => {
    const { source } = start();
    vi.advanceTimersByTime(799);
    expect(status()).toBe("");
    vi.advanceTimersByTime(1);
    expect(status()).toBe("편집기를 준비하고 있어요");
    vi.advanceTimersByTime(2_200);
    expectClean(source);
  });

  it("편집기가 열렸으면 준비가 늦어도 폰과 준비 화면을 유지하고, 늦게 도착해도 이어서 바꾼다", () => {
    const { view } = start();
    pathname = "/edit";
    act(() => view.rerender(<PhoneTransitionHost />));
    // 경로가 바뀌어 원본이 사라져도 복제한 준비 화면은 남는다.
    expect(document.querySelectorAll("[data-editor-skeleton]")).toHaveLength(1);
    land();
    vi.advanceTimersByTime(8_400);
    expect(getPhoneTransitionState()).toBe("waiting");
    expect(status()).toBe("편집기를 준비하고 있어요");
    expect(scrim()!.querySelector("[data-editor-skeleton]")).not.toBeNull();
    arrivePhoneTransition(editor().frame, same);
    settle();
    expect(getPhoneTransitionState()).toBe("arriving");
    expect(status()).toBe("");
  });

  it("편집기가 끝내 준비되지 않으면 12초에 로딩 화면을 돌려준다", () => {
    const { view, source } = start();
    pathname = "/edit";
    act(() => view.rerender(<PhoneTransitionHost />));
    vi.advanceTimersByTime(12_000);
    expectClean(source);
  });

  it.each([
    ["뒤로 가기", () => window.dispatchEvent(new Event("popstate"))],
    ["pagehide", () => window.dispatchEvent(new Event("pagehide"))],
    ["뒤로 가기 캐시 복귀", () => { const event = new Event("pageshow"); Object.defineProperty(event, "persisted", { value: true }); window.dispatchEvent(event); }],
    ["준비 기한 초과", () => handlePhoneTransitionUnsettled("timeout")],
    ["취소", () => cancelPhoneTransition()],
  ])("%s에서 이동 중이어도 즉시 정리한다", (_name, trigger) => {
    const { source } = start();
    arrivePhoneTransition(editor().frame, same);
    settle();
    trigger();
    expect(animations[0].cancel).toHaveBeenCalled();
    expectClean(source);
  });

  it("이동 대기 만료 후 뒤로 가면 다음 편집기 방문에 replace가 전달되지 않는다", () => {
    const { source } = start();
    const payload = { templateId: "basic", platform: "android", autosaveAction: "replace", handoffId: "pending" };
    localStorage.setItem(templateStartStorageKey, JSON.stringify(payload));
    const stop = watchStartAbandon(() => discardPendingTemplateStart(payload.handoffId));
    try {
      vi.advanceTimersByTime(3_000);
      expectClean(source);
      expect(localStorage.getItem(templateStartStorageKey)).toBe(JSON.stringify(payload));
      window.dispatchEvent(new Event("popstate"));
      expect(localStorage.getItem(templateStartStorageKey)).toBeNull();
      expect(takeTemplateStartPayload("user")?.autosaveAction).toBeUndefined();
    } finally {
      stop();
      localStorage.removeItem(templateStartStorageKey);
    }
  });

  it("폰이 3초에 먼저 사라져도 떠난 시작은 거둔다", () => {
    const onAbandon = vi.fn();
    watchStartAbandon(onAbandon);
    const { view, source } = start();
    vi.advanceTimersByTime(3_000);
    expectClean(source);
    pathname = "/guide";
    act(() => view.rerender(<PhoneTransitionHost />));
    expect(onAbandon).toHaveBeenCalledOnce();
  });

  it("편집기 렌더가 실패해 오류 화면이 뜨면 바로 비킨다", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { view, source } = start();
    pathname = "/edit";
    act(() => view.rerender(<PhoneTransitionHost />));
    expect(getPhoneTransitionState()).toBe("flying");
    render(<GlobalRouteError error={new Error("render")} reset={() => {}} />);
    expectClean(source);
  });

  it("준비 화면이 덮고 있는 동안만 가려진 화면의 입력을 막고, 브라우저 단축키는 남긴다", () => {
    const button = document.createElement("button");
    document.body.append(button);
    const received: string[] = [];
    for (const type of ["pointerdown", "click", "keydown"]) button.addEventListener(type, () => received.push(type));
    const send = (event: Event) => { button.dispatchEvent(event); return event.defaultPrevented; };
    const init = { bubbles: true, cancelable: true };
    const all = () => [new Event("pointerdown", init), new MouseEvent("click", init), new KeyboardEvent("keydown", { ...init, key: "Tab" })].map(send);

    const { source } = start();
    expect(all()).toEqual([true, true, true]);
    expect(send(new KeyboardEvent("keydown", { ...init, key: "r", ctrlKey: true }))).toBe(false);
    expect(send(new KeyboardEvent("keydown", { ...init, key: "F5" }))).toBe(false);
    expect(received).toEqual([]);

    arrivePhoneTransition(editor().frame, same);
    settle();
    expect(getPhoneTransitionState()).toBe("arriving");
    expect(all()).toEqual([false, false, false]);
    expect(received).toEqual(["pointerdown", "click", "keydown"]);

    cancelPhoneTransition();
    expectClean(source);
    expect(all()).toEqual([false, false, false]);
  });

  it("편집기로 가는 동안은 유지하고 다른 경로로 가면 정리한다", () => {
    const { view, source } = start();
    pathname = "/edit";
    act(() => view.rerender(<PhoneTransitionHost />));
    expect(getPhoneTransitionState()).toBe("flying");
    pathname = "/template";
    act(() => view.rerender(<PhoneTransitionHost />));
    expectClean(source);
  });

  it("기다리는 중 레이아웃이 바뀌어 폰이 다시 마운트되면 새 폰을 기다린다", () => {
    start();
    handlePhoneTransitionUnsettled("cancelled");
    expect(getPhoneTransitionState()).toBe("flying");
    arrivePhoneTransition(editor().frame, same);
    handlePhoneTransitionUnsettled("cancelled");
    expectClean();
  });

  it("편집기가 준비된 뒤 자리가 바뀌면 한 번만 다시 겨누고, 또 바뀌면 바로 바꾼다", () => {
    start();
    const { frame } = editor();
    arrivePhoneTransition(frame, same);
    settle();
    window.dispatchEvent(new Event("resize"));
    expect(animations).toHaveLength(2);
    box()!.getBoundingClientRect = () => new DOMRect(700, 120, 280, 607);
    frame.getBoundingClientRect = () => new DOMRect(800, 100, 332, 720);
    vi.advanceTimersByTime(100);
    window.dispatchEvent(new Event("resize"));
    expect(animations[0].cancel).toHaveBeenCalled();
    expect(animations[2].options.duration).toBe(472);
    expect(animations[2].keyframes[0].transform).toBe(flipTransform(new DOMRect(700, 120, 280, 607), new DOMRect(800, 100, 332, 720)));
    expect(getPhoneTransitionState()).toBe("arriving");
    frame.getBoundingClientRect = () => new DOMRect(810, 100, 332, 720);
    window.dispatchEvent(new Event("resize"));
    expectClean();
  });

  it("기다리는 중 높이만 바뀌면 준비 화면의 자리를 따라가고, 폭이 바뀌면 정리한다", () => {
    const { source } = start();
    land();
    slotRect = new DOMRect(900, 80, 332, 720);
    window.dispatchEvent(new Event("resize"));
    expect(getPhoneTransitionState()).toBe("flying");
    expect(box()!.style.top).toBe("80px");
    vi.stubGlobal("innerWidth", window.innerWidth + 10);
    window.dispatchEvent(new Event("resize"));
    vi.unstubAllGlobals();
    expectClean(source);
  });

  it("전환이 없으면 도착 신호와 해제가 아무것도 바꾸지 않는다", () => {
    const { view } = { view: render(<PhoneTransitionHost />) };
    const { entry, frame } = editor();
    arrivePhoneTransition(frame, same);
    expect(entry.style.animation).toBe("");
    view.unmount();
    expect(beginPhoneTransition({ frame: phone(modalRect) })).toBe(false);
  });
});

describe("flipTransform", () => {
  it("비율이 같으면 자리와 크기를 그대로 되돌린다", () => {
    expect(flipTransform(new DOMRect(100, 50, 90, 195), new DOMRect(400, 20, 180, 390))).toBe("translate(-300px, 30px) scale(0.5, 0.5)");
  });
  it("비율이 1% 넘게 다르면 균일 배율로 가운데를 맞춘다", () => {
    expect(flipTransform(new DOMRect(0, 0, 100, 300), new DOMRect(0, 0, 200, 400))).toBe("translate(0px, 50px) scale(0.5, 0.5)");
  });
});
