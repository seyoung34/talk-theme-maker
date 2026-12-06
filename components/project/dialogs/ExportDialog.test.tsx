import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { expect, it, vi } from "vitest";
import { ExportDialog } from "./ExportDialog";

it("returns focus to the download button after Escape", async () => {
  function Example() {
    const [open, setOpen] = useState(false);
    return <><button onClick={() => setOpen(true)}>다운로드</button>{open && <ExportDialog
      isExporting={false} isExportQueued={false} isPreparingExport={false} preparationError={null} downloadResult={null}
      platform="android" exportMode="apk" exportName="Theme" progressStep={0} elapsedSeconds={0}
      accountState={null} isAccountLoading={false} isCancellingExport={false}
      onClose={() => setOpen(false)} onModeChange={vi.fn()} onNameChange={vi.fn()} onLogin={vi.fn()}
      onBuyCredits={vi.fn()} onRetryPreparation={vi.fn()} onSubmit={vi.fn()} onCancelExport={vi.fn()}
    />}</>;
  }
  render(<Example />);
  const trigger = screen.getByRole("button", { name: "다운로드" });
  trigger.focus();
  fireEvent.click(trigger);
  fireEvent.keyDown(document, { key: "Escape" });
  await waitFor(() => expect(document.activeElement).toBe(trigger));
  expect(screen.queryByRole("dialog")).toBeNull();
});
