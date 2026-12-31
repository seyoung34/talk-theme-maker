import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";

vi.mock("next/dynamic", () => ({ default: () => ({ job }: { job: { id: string } }) => <div data-testid="modal">{job.id}</div> }));
vi.mock("./AiUsageDashboard", () => ({ default: () => null }));

import AiOperationsConsole from "./AiOperationsConsole";

const base = { engine_job_id: "e", user_id: "u", kind: "generate", error_code: null, cost_usd: 0, created_at: "2026-12-01T00:00:00Z", cleanup_state: null };

it("lists title and concept, and opens only completed results", async () => {
  vi.stubGlobal("fetch", vi.fn(async (url: string) => Response.json(url.includes("settings") ? { settings: null } : { jobs: [
    { ...base, id: "done", status: "settled", title_ko: "봄 고양이", concept_summary: "벚꽃과 고양이", result_available: true },
    { ...base, id: "busy", status: "running", title_ko: null, concept_summary: null, result_available: false },
  ] })));
  render(<AiOperationsConsole />);
  expect(await screen.findByText("봄 고양이")).toBeInTheDocument();
  expect(screen.getByText("벚꽃과 고양이")).toBeInTheDocument();
  expect(screen.getByText("제목 없음")).toBeInTheDocument();
  expect(screen.getByText("컨셉 기록 없음")).toBeInTheDocument();
  const [done, busy] = screen.getAllByRole("button", { name: "결과 보기" });
  expect(busy).toBeDisabled();
  fireEvent.click(done);
  expect(screen.getByTestId("modal")).toHaveTextContent("done");
});
