import { expect, it, vi } from "vitest";
import TemplatePage from "./page";

const listTemplates = vi.hoisted(() => vi.fn(async () => []));
vi.mock("@/lib/admin/aiTemplatesApi", () => ({ listTemplates }));
vi.mock("@/components/template/TemplateGalleryClient", () => ({ default: () => null }));

it.each([undefined, "basic", "theme", "mine", "personal", "ai"])("AI 탭에서만 서버 목록을 읽는다 (%s)", async (tab) => {
  listTemplates.mockClear();
  await TemplatePage({ searchParams: Promise.resolve({ tab }) });
  expect(listTemplates).toHaveBeenCalledTimes(tab === "ai" ? 1 : 0);
});
