import { AppChannelProvider } from "@/components/runtime/AppChannelProvider";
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
      accountState={null} isAccountLoading={false}
      onClose={() => setOpen(false)} onModeChange={vi.fn()} onNameChange={vi.fn()} onLogin={vi.fn()}
      onBuyCredits={vi.fn()} onRetryPreparation={vi.fn()} onSubmit={vi.fn()}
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

it.each([
  [{ used: 0, limit: 1, remaining: 1, resetsAt: "2026-12-08T15:00:00Z", overflowMode: "credit" as const }, "오늘 무료 1/1회 남음", "테마 파일 받기", false],
  [{ used: 1, limit: 1, remaining: 0, resetsAt: "2026-12-08T15:00:00Z", overflowMode: "credit" as const }, "크레딧 1개 사용", "크레딧 충전", false],
  [{ used: 1, limit: 1, remaining: 0, resetsAt: "2026-12-08T15:00:00Z", overflowMode: "block" as const }, "오늘 무료 횟수를 모두 사용했어요 (내일 0시 초기화)", "테마 파일 받기", true],
])("shows quota and selects the correct action", (quota, description, action, disabled) => {
  const onSubmit = vi.fn();
  render(<ExportDialog isExporting={false} isExportQueued={false} isPreparingExport={false} preparationError={null} downloadResult={null}
    platform="android" exportMode="apk" exportName="Theme" progressStep={0} elapsedSeconds={0}
    accountState={{ user: { id: "u" }, credits: 0, isAdmin: false, exportQuota: quota }} isAccountLoading={false}
    onClose={vi.fn()} onModeChange={vi.fn()} onNameChange={vi.fn()} onLogin={vi.fn()} onBuyCredits={vi.fn()} onRetryPreparation={vi.fn()} onSubmit={onSubmit} />);
  expect(screen.getByText(description)).toBeTruthy();
  const button = screen.getByRole("button", { name: action }) as HTMLButtonElement;
  expect(button.disabled).toBe(disabled);
  if (quota.remaining) { fireEvent.click(button); expect(onSubmit).toHaveBeenCalledOnce(); }
});

it.each([[1, "테마 파일 받기"], [0, "크레딧 충전"]])("falls back to balance when quota is unavailable", (credits, action) => {
  const submit = vi.fn();
  const buy = vi.fn();
  render(<ExportDialog isExporting={false} isExportQueued={false} isPreparingExport={false} preparationError={null} downloadResult={null}
    platform="android" exportMode="apk" exportName="Theme" progressStep={0} elapsedSeconds={0}
    accountState={{ user: { id: "u" }, credits, isAdmin: false, exportQuota: null }} isAccountLoading={false}
    onClose={vi.fn()} onModeChange={vi.fn()} onNameChange={vi.fn()} onLogin={vi.fn()} onBuyCredits={buy} onRetryPreparation={vi.fn()} onSubmit={submit} />);
  fireEvent.click(screen.getByRole("button", { name: action }));
  expect(credits ? submit : buy).toHaveBeenCalledOnce();
});

it("skips the format picker when iOS has a single format", () => {
  render(<ExportDialog onGiftSwitch={vi.fn()} isExporting={false} isExportQueued={false} isPreparingExport={false} preparationError={null} downloadResult={null}
    platform="ios" exportMode="ktheme" exportName="Theme" progressStep={0} elapsedSeconds={0}
    accountState={null} isAccountLoading={false} onClose={vi.fn()} onModeChange={vi.fn()} onNameChange={vi.fn()}
    onLogin={vi.fn()} onBuyCredits={vi.fn()} onRetryPreparation={vi.fn()} onSubmit={vi.fn()} />);
  expect(screen.getByRole("button", { name: "Android로 전환" })).toBeTruthy();
  expect(screen.queryByRole("radiogroup")).toBeNull();
});

it("keeps queued exports running when the dialog is closed without offering cancellation", () => {
  const onClose = vi.fn();
  render(<ExportDialog isExporting isExportQueued isPreparingExport={false} preparationError={null} downloadResult={null}
    platform="android" exportMode="apk" exportName="Theme" progressStep={0} elapsedSeconds={0}
    accountState={null} isAccountLoading={false} onClose={onClose} onModeChange={vi.fn()} onNameChange={vi.fn()}
    onLogin={vi.fn()} onBuyCredits={vi.fn()} onRetryPreparation={vi.fn()} onSubmit={vi.fn()} />);
  expect(screen.queryByRole("button", { name: /내보내기 취소|작업 취소/ })).toBeNull();
  expect(screen.getByText(/닫아도 계속 만들어요/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "닫기" }));
  expect(onClose).toHaveBeenCalledOnce();
});

it.each([false, true])("offers gift switching only on web, completed=%s", completed => {
  const switchDevice = vi.fn();
  const dialog = <ExportDialog isExporting={false} isExportQueued={false} isPreparingExport={false} preparationError={null}
    downloadResult={completed ? { platform: "android", mode: "apk", fileName: "theme.apk" } : null}
    platform="android" exportMode="apk" exportName="Theme" progressStep={0} elapsedSeconds={0}
    accountState={null} isAccountLoading={false} onClose={vi.fn()} onModeChange={vi.fn()} onNameChange={vi.fn()}
    onGiftSwitch={switchDevice} onLogin={vi.fn()} onBuyCredits={vi.fn()} onRetryPreparation={vi.fn()} onSubmit={vi.fn()} />;
  const name = completed ? "iPhone용으로도 받기" : "iPhone으로 전환";
  const web = render(dialog);
  fireEvent.click(screen.getByRole("button", { name }));
  expect(switchDevice).toHaveBeenCalledOnce();
  web.unmount();
  render(<AppChannelProvider initialChannel="android-play">{dialog}</AppChannelProvider>);
  expect(screen.queryByRole("button", { name })).toBeNull();
});
