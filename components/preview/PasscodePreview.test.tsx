import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { PasscodePreview } from "./PasscodePreview";

const color = vi.hoisted(() => ({ value: undefined as string | undefined }));
vi.mock("@/components/project/projectModel", () => ({ getResolvedColor: () => color.value }));
vi.mock("@/components/preview/previewResourceUtils", () => ({ findBestFile: () => undefined, previewRoleFilesSignature: () => "", imageUrlForThemeFile: vi.fn() }));
afterEach(cleanup);

it("keeps simulation controls outside the phone and reflects and resets their state", () => {
  const props = { analysis: { summary: { platform: "android" }, files: [], resources: [], diagnostics: [] }, slots: [], colors: {}, selections: {}, template: {}, templateId: "basic" } as unknown as Parameters<typeof PasscodePreview>[0];
  const { container } = render(<PasscodePreview {...props} />);
  const phone = container.querySelector("[data-passcode-device]") as HTMLElement;
  expect(phone).toBeTruthy();
  expect(within(phone).queryByRole("group", { name: "잠금 방식" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "1 입력" }));
  expect(within(phone).getByLabelText("1자리 입력됨")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "입력 상태 초기화" }));
  expect(within(phone).getByLabelText("0자리 입력됨")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: /패턴/ }));
  expect(within(phone).getByText("잠금해제 패턴을 입력해주세요.")).toBeTruthy();
});

it("places controls outside the optional device frame", () => {
  const props = { analysis: { summary: { platform: "android" }, files: [], resources: [], diagnostics: [] }, slots: [], colors: {}, selections: {}, template: {}, templateId: "basic", deviceFrame: true } as unknown as Parameters<typeof PasscodePreview>[0];
  const { container } = render(<PasscodePreview {...props} />);
  const frame = container.querySelector("[data-preview-frame]") as HTMLElement;
  expect(frame.querySelector("[data-passcode-device]")).toBeTruthy();
  expect(within(frame).queryByRole("button", { name: "입력 상태 초기화" })).toBeNull();
  expect(screen.getByRole("button", { name: "입력 상태 초기화" }).parentElement?.parentElement?.parentElement?.className).toContain("lg:left-[calc(100%+8px)]");
});

it("shows contrast warnings outside the phone", () => {
  color.value = "#ffffff";
  const props = { analysis: { summary: { platform: "android" }, files: [], resources: [], diagnostics: [] }, slots: [], colors: {}, selections: {}, template: {}, templateId: "basic" } as unknown as Parameters<typeof PasscodePreview>[0];
  const { container } = render(<PasscodePreview {...props} />);
  expect(screen.getByRole("status").textContent).toContain("대비가 낮습니다");
  expect(container.querySelector("[data-passcode-device] [role=status]")).toBeNull();
  color.value = undefined;
});

it("renders the selected background ring above the phone content without intercepting clicks", () => {
  const props = { analysis: { summary: { platform: "android" }, files: [], resources: [], diagnostics: [] }, slots: [{ id: "background", role: "passcode_background" }], selectedSlotId: "background", colors: {}, selections: {}, template: {}, templateId: "basic" } as unknown as Parameters<typeof PasscodePreview>[0];
  const { container } = render(<PasscodePreview {...props} />);
  const device = container.querySelector("[data-passcode-device]")!;
  const ring = device.querySelector("[data-passcode-background-selection]")!;
  expect(device.lastElementChild).toBe(ring);
  expect(ring.className).toContain("pointer-events-none");
});
