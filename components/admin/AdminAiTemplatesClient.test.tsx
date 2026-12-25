import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import AdminAiTemplatesClient from "./AdminAiTemplatesClient";
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
it("shows publication validation errors without changing the switch", async () => {
  const fetch = vi.fn().mockResolvedValueOnce(Response.json({ templates: [{ id: "id", slug: "sample", title: "예시", prompt_ko: "강아지", subject_highlight: "", style_template_id: null, sort_order: 10, is_public: false, thumbnailUrl: null }] })).mockResolvedValueOnce(Response.json({ error: "공개하려면 썸네일이 필요합니다." }, { status: 400 }));
  vi.stubGlobal("fetch", fetch); render(<AdminAiTemplatesClient />);
  fireEvent.click(await screen.findByRole("switch"));
  expect(await screen.findByRole("alert")).toHaveTextContent("공개하려면 썸네일이 필요합니다.");
  expect(screen.getByRole("switch")).toHaveAttribute("aria-checked", "false");
  expect(JSON.parse(fetch.mock.calls[1][1].body)).toEqual({ is_public: true, expected: { styleTemplateId: null, styleVersion: null, isPublic: false } });
});
it("creates an unspecified-style draft using the API field contract", async () => {
  const fetch = vi.fn().mockImplementation(async () => Response.json({ templates: [] }));
  vi.stubGlobal("fetch", fetch); render(<AdminAiTemplatesClient />);
  await screen.findByText("등록된 AI 템플릿이 없습니다.");
  fireEvent.click(screen.getByText("새 템플릿"));
  fireEvent.change(screen.getByLabelText("슬러그"), { target: { value: "sample" } });
  fireEvent.change(screen.getByLabelText("제목"), { target: { value: "강아지" } });
  fireEvent.change(screen.getByLabelText("프롬프트"), { target: { value: "귀여운 강아지" } });
  fireEvent.submit(screen.getByRole("form", { name: "AI 템플릿 편집" }));
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(3));
  expect(JSON.parse(fetch.mock.calls[1][1].body)).toMatchObject({ slug: "sample", styleTemplateId: null, thumbnailPath: null, promptKo: "귀여운 강아지" });
});
it("sends only the edited fields with the card state the screen shows", async () => {
  const item = { id: "id", slug: "sample", title: "예시", prompt_ko: "강아지", subject_highlight: "", style_template_id: null, style_version: null, thumbnail_path: null, sort_order: 10, is_public: true, thumbnailUrl: null };
  const fetch = vi.fn().mockImplementation(async () => Response.json({ templates: [item] }));
  vi.stubGlobal("fetch", fetch); render(<AdminAiTemplatesClient />);
  fireEvent.click(await screen.findByRole("button", { name: "수정" }));
  fireEvent.change(screen.getByLabelText("제목"), { target: { value: "새 제목" } });
  fireEvent.submit(screen.getByRole("form", { name: "AI 템플릿 편집" }));
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(3));
  expect(JSON.parse(fetch.mock.calls[1][1].body)).toEqual({ title: "새 제목", expected: { styleTemplateId: null, styleVersion: null, isPublic: true } });
});
