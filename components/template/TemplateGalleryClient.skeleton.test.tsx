import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const search = vi.hoisted(() => ({ value: "tab=ai" }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), prefetch: vi.fn() }), useSearchParams: () => new URLSearchParams(search.value), usePathname: () => "/template" }));
vi.mock("@/components/layout/SiteHeader", () => ({ default: () => null }));
vi.mock("@/components/common/InAppBrowserNotice", () => ({ default: () => null }));
vi.mock("@/lib/analytics/ga4", async (original) => ({ ...(await original<typeof import("@/lib/analytics/ga4")>()), trackAnalyticsEvent: vi.fn() }));
vi.mock("@/lib/theme/systemTemplates", () => ({ systemTemplateRepository: { listPage: async () => ({ items: [] }) } }));

import TemplateGalleryClient from "./TemplateGalleryClient";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("AI 템플릿 로딩 스켈레톤", () => {
  it("initialAiTemplates 없이 응답을 기다리는 동안 내장 카드 대신 스켈레톤 4개를 그린다", () => {
    vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
    render(<TemplateGalleryClient />);
    expect(screen.getAllByTestId("ai-template-skeleton")).toHaveLength(4);
    expect(screen.queryByText("공개된 AI 템플릿이 없어요")).toBeNull();
  });
  it("initialAiTemplates가 있으면 스켈레톤 없이 서버 순서대로 첫 렌더부터 그린다", () => {
    const fetchMock = vi.fn(); vi.stubGlobal("fetch", fetchMock);
    const doodle = { slug: "silly-doodle", title: "하찮은 낙서", promptKo: "하찮은 낙서 고양이", subjectHighlight: "고양이", thumbnailUrl: "/images/ai-templates/silly-doodle.webp", styleTemplateId: null };
    render(<TemplateGalleryClient initialAiTemplates={[doodle]} />);
    expect(screen.queryAllByTestId("ai-template-skeleton")).toHaveLength(0);
    expect(screen.getByRole("button", { name: "하찮은 낙서" })).toBeTruthy();
    expect(fetchMock.mock.calls.some(([url]) => String(url).startsWith("/api/ai-templates"))).toBe(false);
  });
});
