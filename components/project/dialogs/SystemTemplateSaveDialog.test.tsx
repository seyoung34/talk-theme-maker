import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { SystemTemplateSaveDialog } from "./SystemTemplateSaveDialog";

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
