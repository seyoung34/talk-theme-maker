// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { handleStartRoute, watchStartAbandon } from "@/components/template/startAbandonWatch";

let navigation: EventTarget;
let stop = () => {};
const onAbandon = vi.fn();
const navigate = (url: string, downloadRequest: string | null = null) =>
  navigation.dispatchEvent(Object.assign(new Event("navigate"), { destination: { url: new URL(url, location.href).href }, downloadRequest }));
const fire = (name: string) => window.dispatchEvent(new Event(name));

beforeEach(() => {
  navigation = new EventTarget();
  vi.stubGlobal("navigation", navigation);
  history.replaceState(null, "", "/template");
  onAbandon.mockReset();
  stop = watchStartAbandon(onAbandon);
});
afterEach(() => { stop(); vi.unstubAllGlobals(); });

it("뒤로 가면 한 번만 거둔다", () => {
  fire("popstate");
  fire("popstate");
  expect(onAbandon).toHaveBeenCalledOnce();
});

it("편집기 안의 이력 이동은 떠난 것이 아니고, 그 뒤 갤러리로 돌아가면 거둔다", () => {
  history.replaceState(null, "", "/edit");
  fire("popstate");
  handleStartRoute("/edit");
  expect(onAbandon).not.toHaveBeenCalled();
  handleStartRoute("/template");
  expect(onAbandon).toHaveBeenCalledOnce();
});

it.each([
  ["다른 문서로 떠나면 거둔다", () => navigate("/guide"), 1],
  ["다른 사이트의 /edit도 다른 문서다", () => navigate("https://other.test/edit"), 1],
  ["편집기를 전체 새로고침으로 열면 남긴다", () => navigate("/edit"), 0],
  ["내려받기는 이동이 아니다", () => navigate("/file.zip", "file.zip"), 0],
  ["목적지를 모르면 남긴다", () => {}, 0],
])("pagehide: %s", (_name, leave, calls) => {
  leave();
  fire("pagehide");
  expect(onAbandon).toHaveBeenCalledTimes(calls);
});

it("새 시작이 앞선 감시를 대신한다", () => {
  const next = vi.fn();
  stop = watchStartAbandon(next);
  fire("popstate");
  expect(onAbandon).not.toHaveBeenCalled();
  expect(next).toHaveBeenCalledOnce();
});
