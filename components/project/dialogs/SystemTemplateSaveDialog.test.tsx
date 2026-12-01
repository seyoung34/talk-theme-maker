import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useState } from "react";
import { SystemTemplateSaveDialog } from "./SystemTemplateSaveDialog";

afterEach(cleanup);

it("requires a separate confirmation for the listed platform roles", () => {
  const submit = vi.fn();
  const confirm = vi.fn();
  const noop = vi.fn();
  render(<SystemTemplateSaveDialog isSaving title="테마" description="" tags="" status="published" visibility="public" pricingType="free" priceAmount="" creditCost="" onClose={noop} onTitleChange={noop} onDescriptionChange={noop} onTagsChange={noop} onStatusChange={noop} onVisibilityChange={noop} onPricingTypeChange={noop} onPriceAmountChange={noop} onCreditCostChange={noop} onSubmit={submit} roleChanges={[{ platform: "ios", role: "main_title_color" }]} onConfirmRoleChanges={confirm} />);
  expect(screen.getByText("ios · main_title_color")).toBeTruthy();
  expect(submit).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "확인하고 저장" }));
  expect(confirm).toHaveBeenCalledWith(true);
  expect(submit).not.toHaveBeenCalled();
});

it("확인 창에 초점을 옮기고 Escape 취소 후 저장 대화상자로 돌아간다", () => {
  const resolved = vi.fn();
  const noop = vi.fn();
  function Example() {
    const [changes, setChanges] = useState<{ platform: string; role: string }[] | null>(null);
    return <SystemTemplateSaveDialog isSaving={Boolean(changes)} title="테마" description="" tags="" status="published" visibility="public" pricingType="free" priceAmount="" creditCost="" onClose={noop} onTitleChange={noop} onDescriptionChange={noop} onTagsChange={noop} onStatusChange={noop} onVisibilityChange={noop} onPricingTypeChange={noop} onPriceAmountChange={noop} onCreditCostChange={noop} onSubmit={() => setChanges([{ platform: "ios", role: "main_title_color" }])} roleChanges={changes} onConfirmRoleChanges={value => { resolved(value); setChanges(null); }} />;
  }
  render(<Example />);
  fireEvent.click(screen.getByRole("button", { name: "저장" }));
  const confirm = screen.getByRole("button", { name: "확인하고 저장" });
  expect(document.activeElement).toBe(confirm);
  fireEvent.keyDown(confirm, { key: "Escape" });
  expect(resolved).toHaveBeenCalledWith(false);
  expect(screen.queryByRole("alertdialog")).toBeNull();
  expect(screen.getByRole("dialog", { name: "시스템 템플릿 저장" }).contains(document.activeElement)).toBe(true);
  expect(document.activeElement?.tagName).toBe("SECTION");
});
