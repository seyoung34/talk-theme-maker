// @vitest-environment happy-dom
import { act, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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
/** 이동이 실제로 시작되기까지 밀린 시간. */
let startLag = 0;
const root = document.documentElement;
const layer = () => document.querySelector<HTMLElement>(".tt-phone-transition-layer")!;
const box = () => layer().querySelector<HTMLElement>("[data-phone-transition-box]");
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

function editor(rect = new DOMRect(900, 100, 332, 720)) {
  const entry = document.createElement("div");
  entry.setAttribute("data-editor-entry", "");
  entry.innerHTML = "<h1>내 테마</h1>";
  document.body.append(entry);
  return { entry, frame: phone(rect, entry) };
}

const drawImage = vi.fn();
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
  pathname = "/template";
  animations = [];
  reducedMotion = false;
  startLag = 0;
  drawImage.mockReset();
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation((() => ({ drawImage })) as never);
  vi.spyOn(window, "matchMedia").mockImplementation((query) => ({ matches: query.includes("reduced-motion") ? reducedMotion : true }) as MediaQueryList);
  HTMLElement.prototype.animate = function (keyframes: Keyframe[], options: KeyframeAnimationOptions) {
    const startedAt = performance.now() + startLag;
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
    expect(getPhoneTransitionState()).toBe("holding");
    expect(layer().getAttribute("aria-hidden")).toBe("true");
    expect(layer().hasAttribute("inert")).toBe(true);
    expect(box()!.style).toMatchObject({ left: "595px", top: "150px", width: "249px", height: "540px" });
    expect(box()!.textContent).toBe("친구");
    expect(box()!.querySelector("[id], [tabindex], [data-preview-frame]")).toBeNull();
    expect(drawImage).toHaveBeenCalledWith(source.querySelector("canvas"), 0, 0);
    expect(source.hasAttribute("data-phone-transition-source")).toBe(true);
    expect(source.querySelector("#dup")).not.toBeNull();
  });

  it.each([
    ["아직 받지 못한 이미지", (source: HTMLElement) => { const image = document.createElement("img"); Object.defineProperty(image, "complete", { value: false }); source.append(image); }],
    ["받지 못한 이미지", (source: HTMLElement) => { const image = document.createElement("img"); Object.defineProperties(image, { complete: { value: true }, naturalWidth: { value: 0 } }); source.append(image); }],
    ["복사할 수 없는 캔버스", () => { vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValue(null); }],
  ])("%s가 있으면 가짜 폰을 만들지 않는다", (_name, spoil) => {
    render(<PhoneTransitionHost />);
    const source = phone(modalRect);
    spoil(source);
    expect(beginPhoneTransition({ frame: source })).toBe(false);
    expectClean(source);
  });

  it("도착한 폰으로 옮기고 마지막 80ms에 실제 폰을 보인 뒤 치운다", () => {
    const { source } = start();
    const { entry, frame } = editor();
    arrivePhoneTransition(frame, (origin) => origin.screenId === "friends" && origin.platform === "android");
    expect(getPhoneTransitionState()).toBe("moving");
    expect(animations[0].options).toMatchObject({ duration: 340, easing: "cubic-bezier(.22,1,.36,1)" });
    expect(animations[0].keyframes[0].transform).toBe(flipTransform(modalRect, new DOMRect(900, 100, 332, 720)));
    expect(box()!.style.left).toBe("900px");
    vi.advanceTimersByTime(259);
    expect(getPhoneTransitionState()).toBe("moving");
    vi.advanceTimersByTime(1);
    expect(getPhoneTransitionState()).toBe("revealed");
    expect(animations[1].options.duration).toBe(80);
    animations[1].onfinish!();
    expectClean(source);
    // 표식을 떼어도 편집기 등장 효과가 뒤늦게 시작되지 않는다.
    expect(entry.style.animation).toContain("none");
    expect(document.activeElement).toBe(entry.querySelector("h1"));
  });

  it("이동이 늦게 시작되면 그만큼 늦게 실제 폰을 보인다", () => {
    start();
    startLag = 50;
    arrivePhoneTransition(editor().frame, same);
    vi.advanceTimersByTime(300);
    expect(getPhoneTransitionState()).toBe("moving");
    vi.advanceTimersByTime(10);
    expect(getPhoneTransitionState()).toBe("revealed");
  });

  it("다른 장면이면 착지한 뒤 120ms로 바꾸고, 대화상자가 있으면 포커스를 옮기지 않는다", () => {
    start({ screenId: "profile" });
    const { entry, frame } = editor();
    const dialog = document.createElement("div");
    dialog.setAttribute("role", "dialog");
    document.body.append(dialog);
    arrivePhoneTransition(frame, () => false);
    vi.advanceTimersByTime(300);
    expect(getPhoneTransitionState()).toBe("moving");
    animations[0].onfinish!();
    expect(animations[1].options.duration).toBe(120);
    animations[1].onfinish!();
    expectClean();
    expect(document.activeElement).not.toBe(entry.querySelector("h1"));
  });

  it.each([
    ["움직임 줄이기", () => { reducedMotion = true; }],
    ["still 플래그", () => vi.stubEnv("NEXT_PUBLIC_PHONE_TRANSITION", "still")],
    ["Web Animations 미지원", () => { HTMLElement.prototype.animate = undefined as never; }],
    ["1.5초 초과", () => vi.advanceTimersByTime(1_500)],
  ])("%s이면 이동 없이 바로 바꾼다", (_name, arrange) => {
    const { source } = start();
    arrange();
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

  it("400ms에 안내하고 1.5초에 진행 패널을 허용하고 3초에 치운다", () => {
    const { source } = start();
    vi.advanceTimersByTime(399);
    expect(status()).toBe("");
    vi.advanceTimersByTime(1);
    expect(status()).toBe("편집기를 준비하고 있어요");
    expect(root.hasAttribute("data-phone-transition-late")).toBe(false);
    vi.advanceTimersByTime(1_100);
    expect(root.hasAttribute("data-phone-transition-late")).toBe(true);
    vi.advanceTimersByTime(1_500);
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

  it("편집기로 가는 동안은 유지하고 다른 경로로 가면 정리한다", () => {
    const { view, source } = start();
    pathname = "/edit";
    act(() => view.rerender(<PhoneTransitionHost />));
    expect(getPhoneTransitionState()).toBe("holding");
    pathname = "/template";
    act(() => view.rerender(<PhoneTransitionHost />));
    expectClean(source);
  });

  it("기다리는 중 레이아웃이 바뀌어 폰이 다시 마운트되면 새 폰을 기다린다", () => {
    start();
    handlePhoneTransitionUnsettled("cancelled");
    expect(getPhoneTransitionState()).toBe("holding");
    arrivePhoneTransition(editor().frame, same);
    handlePhoneTransitionUnsettled("cancelled");
    expectClean();
  });

  it("이동 중 자리가 바뀌면 한 번만 다시 겨누고, 또 바뀌면 바로 바꾼다", () => {
    start();
    const { frame } = editor();
    arrivePhoneTransition(frame, same);
    window.dispatchEvent(new Event("resize"));
    expect(animations).toHaveLength(1);
    box()!.getBoundingClientRect = () => new DOMRect(700, 120, 280, 607);
    frame.getBoundingClientRect = () => new DOMRect(800, 100, 332, 720);
    vi.advanceTimersByTime(100);
    window.dispatchEvent(new Event("resize"));
    expect(animations[1].options.duration).toBe(240);
    expect(animations[1].keyframes[0].transform).toBe(flipTransform(new DOMRect(700, 120, 280, 607), new DOMRect(800, 100, 332, 720)));
    vi.advanceTimersByTime(159);
    expect(getPhoneTransitionState()).toBe("moving");
    frame.getBoundingClientRect = () => new DOMRect(810, 100, 332, 720);
    window.dispatchEvent(new Event("resize"));
    expectClean();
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
