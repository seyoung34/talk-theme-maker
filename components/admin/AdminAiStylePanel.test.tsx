import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import AdminAiStylePanel from "./AdminAiStylePanel";

const definition = (text: string) => ({ planDirection: text, ownWords: ["가짜", "fake"] });
let versions: { version: number; definition: ReturnType<typeof definition>; note: string; createdAt: string }[];
let saveStatus: number;
const calls: { url: string; method: string; body: Record<string, unknown> }[] = [];
const onChanged = vi.fn(async () => {});
const onDirtyChange = vi.fn();
const card = { id: "card-id", title: "예시", styleId: "fake-style", styleVersion: 2, isPublic: true, promptKo: "고양이" };
const open = async (change: Partial<typeof card> = {}) => { render(<AdminAiStylePanel card={{ ...card, ...change }} onChanged={onChanged} onDirtyChange={onDirtyChange} />); await screen.findByRole("tab", { name: "버전 이력" }); };
const tab = (name: string) => fireEvent.mouseDown(screen.getByRole("tab", { name }), { button: 0 });
const direction = () => screen.getByLabelText("그림체 설명");
beforeEach(() => {
  calls.length = 0; saveStatus = 201; onChanged.mockClear();
  versions = [3, 2, 1].map(version => ({ version, definition: definition(`text ${version}`), note: `메모 ${version}`, createdAt: "2026-12-26T00:00:00Z" }));
  vi.stubGlobal("confirm", vi.fn(() => true));
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    if (!init.method) return Response.json({ versions });
    const body = JSON.parse(String(init.body)); calls.push({ url, method: init.method, body });
    if (url.endsWith("/preview")) return Response.json({ planner: { instructions: "INSTRUCTIONS", input: "INPUT" }, images: { commonStyleLine: "LINE", tabIcons: "ICONS" } });
    if (url.endsWith("/versions")) {
      versions = [{ version: 4, definition: definition(saveStatus === 409 ? "other admin" : body.definition.planDirection), note: "", createdAt: "2026-12-27T00:00:00Z" }, ...versions];
      return saveStatus === 409 ? Response.json({ error: "다른 곳에서 저장됨" }, { status: 409 }) : Response.json({ version: 4 }, { status: 201 });
    }
    return Response.json({ template: {} });
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("opens the latest wording and saves edits as a new version without publishing", async () => {
  await open();
  expect(direction()).toHaveValue("text 3");
  expect(screen.getByText("공개 중 · 버전 2")).toBeInTheDocument();
  expect(screen.getByText("미공개 수정 있음 · 버전 3")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "새 버전으로 저장" })).toBeDisabled();
  fireEvent.change(direction(), { target: { value: "edited" } });
  expect(onDirtyChange).toHaveBeenLastCalledWith(true);
  fireEvent.click(screen.getByRole("button", { name: "새 버전으로 저장" }));
  expect(await screen.findByText(/4번 버전을 저장했습니다/)).toBeInTheDocument();
  expect(calls).toEqual([{ url: "/api/admin/ai-styles/fake-style/versions", method: "POST", body: { baseVersion: 3, definition: definition("edited"), note: "" } }]);
  // 저장 메시지는 dirty를 알리는 effect보다 먼저 화면에 보인다.
  await waitFor(() => expect(onDirtyChange).toHaveBeenLastCalledWith(false));
});
it("shows field problems without calling the server", async () => {
  await open();
  fireEvent.change(direction(), { target: { value: "two\nlines" } });
  fireEvent.click(screen.getByRole("button", { name: "새 버전으로 저장" }));
  expect(screen.getByRole("alert")).toBeInTheDocument();
  expect(direction()).toHaveAttribute("aria-invalid", "true");
  expect(calls).toHaveLength(0);
});
it("keeps the draft when someone else saved first", async () => {
  saveStatus = 409; await open();
  fireEvent.change(direction(), { target: { value: "my draft" } });
  fireEvent.click(screen.getByRole("button", { name: "새 버전으로 저장" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("다른 곳에서 저장됨");
  expect(direction()).toHaveValue("my draft");
  // 409 알림이 먼저 뜨고, 버전 목록은 그 뒤에 다시 받는다.
  expect(await screen.findByText("미공개 수정 있음 · 버전 4")).toBeInTheDocument();
});
it("publishes a newer version and rolls back to an older one", async () => {
  await open(); tab("버전 이력");
  expect(screen.getAllByRole("listitem")).toHaveLength(3);
  fireEvent.click(screen.getByRole("button", { name: "버전 3 공개" }));
  await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1));
  fireEvent.click(screen.getByRole("button", { name: "1번 버전으로 되돌리기" }));
  await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(2));
  expect(calls).toEqual([3, 1].map(styleVersion => ({ url: "/api/admin/ai-templates/card-id", method: "PATCH", body: { styleVersion, expected: { styleTemplateId: "fake-style", styleVersion: 2, isPublic: true } } })));
  vi.mocked(window.confirm).mockReturnValue(false);
  fireEvent.click(screen.getByRole("button", { name: "버전 3 공개" }));
  expect(calls).toHaveLength(2);
});
it("previews the unsaved draft and labels what is exact and what is an example", async () => {
  await open();
  fireEvent.change(direction(), { target: { value: "draft" } });
  tab("최종 지시문");
  fireEvent.click(screen.getByRole("button", { name: "최종 지시문 보기" }));
  expect(within(await screen.findByRole("region", { name: "기획 모델" })).getByText("실제와 같음")).toBeInTheDocument();
  const images = within(screen.getByRole("region", { name: "이미지 모델" }));
  expect(images.getByText("예시")).toBeInTheDocument();
  expect(images.getByText("ICONS")).toBeInTheDocument();
  expect(calls[0].body).toEqual({ id: "fake-style", definition: definition("draft"), concept: "고양이" });
  fireEvent.change(screen.getByLabelText("예시 문장"), { target: { value: "강아지" } });
  expect(screen.getByText(/다시 불러와 주세요/)).toBeInTheDocument();
});
it("imports a file as an unsaved draft, rejects another style's file, and exports the saved version", async () => {
  await open();
  const upload = (id: string) => fireEvent.change(screen.getByLabelText("그림체 JSON 파일"), { target: { files: [new File([JSON.stringify({ schema: 1, id, definition: definition("from file") })], "style.json")] } });
  upload("other-style");
  expect(await screen.findByRole("alert")).toHaveTextContent("파일의 ID가 다릅니다");
  expect(direction()).toHaveValue("text 3");
  upload("fake-style");
  await waitFor(() => expect(direction()).toHaveValue("from file"));
  expect(calls).toHaveLength(0);
  let blob: Blob | undefined;
  const create = vi.spyOn(URL, "createObjectURL").mockImplementation(value => { blob = value as Blob; return "blob:x"; });
  const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  fireEvent.click(screen.getByRole("button", { name: "JSON 내보내기" }));
  expect(JSON.parse(await blob!.text())).toEqual({ schema: 1, id: "fake-style", definition: definition("text 3") });
  create.mockRestore(); click.mockRestore();
});
