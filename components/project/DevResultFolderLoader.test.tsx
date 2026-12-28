import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const read = vi.hoisted(() => vi.fn());
vi.mock("@/lib/theme/engineResult/localResultFolder", () => ({ readLocalResultFolder: read }));

import { DevResultFolderLoader } from "./DevResultFolderLoader";

const loaded = { ok: true, manifest: { plan: { titleKo: "모의" }, revision: 3 }, files: new Map(), manifestPath: "job/manifest.json" };
const choose = () => fireEvent.change(screen.getByTestId("dev-result-folder-input"), { target: { files: [new File(["{}"], "manifest.json")] } });

afterEach(() => { cleanup(); vi.unstubAllEnvs(); read.mockReset(); });

describe("DevResultFolderLoader", () => {
  it("운영 빌드에서는 아무것도 그리지 않는다", () => {
    vi.stubEnv("NODE_ENV", "production");
    const { container } = render(<DevResultFolderLoader onApply={vi.fn()} />);
    expect(container.innerHTML).toBe("");
  });

  it("읽기 실패를 화면에 보여 주고 적용하지 않는다", async () => {
    read.mockResolvedValue({ ok: false, message: "manifest.json을 찾지 못했어요.", details: ["a.png"] });
    const onApply = vi.fn();
    render(<DevResultFolderLoader onApply={onApply} />);
    choose();
    expect((await screen.findByRole("alert")).textContent).toContain("찾지 못했어요");
    expect(onApply).not.toHaveBeenCalled();
  });

  it("직접 수정한 항목이 있으면 유지·덮어쓰기를 고르게 한다", async () => {
    read.mockResolvedValue(loaded);
    const onApply = vi.fn()
      .mockResolvedValueOnce({ ok: false, reason: "comparison" })
      .mockResolvedValueOnce({ ok: true, summary: { bubbleFallback: null } });
    render(<DevResultFolderLoader onApply={onApply} />);
    choose();
    fireEvent.click(await screen.findByRole("button", { name: "내 수정 유지" }));
    expect((await screen.findByRole("status")).textContent).toContain("revision 3");
    expect(onApply.mock.calls[0]![2]).toEqual({ name: "모의", overwriteRoles: undefined });
    expect(onApply.mock.calls[1]![2]).toEqual({ name: "모의", overwriteRoles: [] });
  });
});
