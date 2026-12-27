import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { PasscodePreview } from "./PasscodePreview";

const color = vi.hoisted(() => ({ value: undefined as string | undefined }));
vi.mock("@/components/project/projectModel", () => ({ getResolvedColor: () => color.value }));
vi.mock("@/components/preview/previewResourceUtils", () => ({ findBestFile: () => undefined, previewRoleFilesSignature: () => "", imageUrlForThemeFile: vi.fn(), usePreviewRoleUrls: () => ({}) }));
afterEach(() => { cleanup(); });

it("resets entered digits when the controlled mode changes", () => {
  const props = { analysis: { summary: { platform: "android" }, files: [], resources: [], diagnostics: [] }, slots: [], colors: {}, selections: {}, template: {}, templateId: "basic", onModeChange: vi.fn() } as unknown as Parameters<typeof PasscodePreview>[0];
  const { rerender } = render(<PasscodePreview {...props} mode="number" />);
  fireEvent.click(screen.getByRole("button", { name: "1 입력" }));
  expect(screen.getByLabelText("1자리 입력됨")).toBeTruthy();
  rerender(<PasscodePreview {...props} mode="pattern" />);
  expect(screen.getByText("잠금해제 패턴을 입력해주세요.")).toBeTruthy();
  rerender(<PasscodePreview {...props} mode="number" />);
  expect(screen.getByLabelText("0자리 입력됨")).toBeTruthy();
});

it("shows contrast warnings outside the phone", () => {
  color.value = "#ffffff";
  const props = { analysis: { summary: { platform: "android" }, files: [], resources: [], diagnostics: [] }, slots: [], colors: {}, selections: {}, template: {}, templateId: "basic" } as unknown as Parameters<typeof PasscodePreview>[0];
  const { container } = render(<PasscodePreview {...props} mode="number" onModeChange={() => {}} />);
  expect(screen.getByRole("status").textContent).toContain("대비가 낮습니다");
  expect(container.querySelector("[data-passcode-device] [role=status]")).toBeNull();
  color.value = undefined;
});

// @good-test 2026-12-02 로컬: components/preview/PasscodePreview.tsx의 실수를 잡아냈다.
it("renders the selected background ring above the phone content without intercepting clicks", () => {
  const props = { analysis: { summary: { platform: "android" }, files: [], resources: [], diagnostics: [] }, slots: [{ id: "background", role: "passcode_background" }], selectedSlotId: "background", colors: {}, selections: {}, template: {}, templateId: "basic" } as unknown as Parameters<typeof PasscodePreview>[0];
  const { container } = render(<PasscodePreview {...props} mode="number" onModeChange={() => {}} />);
  const device = container.querySelector("[data-passcode-device]")!;
  const ring = device.querySelector("[data-passcode-background-selection]")!;
  expect(ring.previousElementSibling).toBeTruthy();
  expect(ring.className).toContain("pointer-events-none");
});

it("can hide contrast warnings for read-only viewers", () => {
  color.value = "#ffffff";
  const props = { analysis: { summary: { platform: "android" }, files: [], resources: [], diagnostics: [] }, slots: [], colors: {}, selections: {}, template: {}, templateId: "basic" } as unknown as Parameters<typeof PasscodePreview>[0];
  render(<PasscodePreview {...props} mode="number" onModeChange={() => {}} hideContrastWarning />);
  expect(screen.queryByRole("status")).toBeNull();
  color.value = undefined;
});
