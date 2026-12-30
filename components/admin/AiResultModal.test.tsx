import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeAll, beforeEach, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ download: vi.fn(), build: vi.fn(), panel: vi.fn() }));
vi.mock("@/lib/theme/engineResult/client", () => ({ downloadAiJobResult: m.download }));
vi.mock("@/components/template/aiHistoryRecord", () => ({ buildAiResultRecord: m.build }));
vi.mock("@/components/template/userTemplateVisual", () => ({ withEditorColors: async (record: unknown) => record }));
vi.mock("@/components/project/ProjectPreviewPanel", () => ({
  ProjectPreviewPanel: (props: { activeSection: string; readOnly: boolean; analysis: { summary: { platform: string } } }) => {
    m.panel(props);
    return <div data-testid="panel">{props.analysis.summary.platform}:{props.activeSection}:{String(props.readOnly)}</div>;
  },
}));
vi.mock("@/components/project/MobileScaledPreview", () => ({ MobileScaledPreview: ({ children }: { children: React.ReactNode }) => <>{children}</> }));

import AiResultModal from "./AiResultModal";

const job = { id: "row-1", engine_job_id: "engine-1", user_id: "u", kind: "generate", status: "settled", error_code: null, cost_usd: 0, created_at: "2026-12-01T00:00:00Z", cleanup_state: null };
const record = { colors: {}, candidateSelections: {}, uploads: {}, bubbleEdits: { geometry: {}, markers: {}, insets: {}, stretch: {}, flipX: {} } };

beforeAll(() => { HTMLDialogElement.prototype.showModal ??= function () { this.open = true; }; });
beforeEach(() => {
  vi.clearAllMocks();
  m.download.mockResolvedValue({ manifest: {}, files: new Map() });
  m.build.mockResolvedValue(record);
});

it("shows a read-only preview from the admin proxy and switches screens and platform", async () => {
  render(<AiResultModal job={job} close={() => {}} />);
  expect(screen.getByText("AI 원본 결과 — 사용자가 편집한 내용은 포함되지 않음")).toBeInTheDocument();
  await waitFor(() => expect(screen.getByTestId("panel")).toHaveTextContent("android:main:true"));
  expect(m.download).toHaveBeenCalledWith("row-1", expect.objectContaining({ baseUrl: "/api/admin/ai/jobs", cache: false, proxyOnly: true }));
  for (const name of ["친구", "채팅", "채팅방", "잠금화면", "더보기"]) expect(screen.getByRole("button", { name })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "채팅방" }));
  expect(screen.getByTestId("panel")).toHaveTextContent("android:chatroom:true");
  fireEvent.click(screen.getByRole("button", { name: "iOS" }));
  await waitFor(() => expect(screen.getByTestId("panel")).toHaveTextContent("ios:chatroom:true"));
  expect(m.download).toHaveBeenCalledTimes(1);
});

it("does not request a reference-photo result until the admin reveals it", async () => {
  render(<AiResultModal job={{ ...job, has_references: true }} close={() => {}} />);
  expect(m.download).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "결과 표시" }));
  await waitFor(() => expect(screen.getByTestId("panel")).toBeInTheDocument());
});

it("reports a failed load", async () => {
  m.download.mockRejectedValue(new Error("볼 수 있는 생성 결과가 없습니다."));
  render(<AiResultModal job={job} close={() => {}} />);
  await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("볼 수 있는 생성 결과가 없습니다."));
});
