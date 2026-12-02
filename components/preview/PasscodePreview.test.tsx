import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { PasscodePreview } from "./PasscodePreview";

const color = vi.hoisted(() => ({ value: undefined as string | undefined }));
const motionPreference = vi.hoisted(() => ({ reduced: false }));
vi.mock("motion/react", async (importOriginal) => ({ ...await importOriginal<typeof import("motion/react")>(), useReducedMotion: () => motionPreference.reduced }));
vi.mock("@/components/project/projectModel", () => ({ getResolvedColor: () => color.value }));
vi.mock("@/components/preview/previewResourceUtils", () => ({ findBestFile: () => undefined, previewRoleFilesSignature: () => "", imageUrlForThemeFile: vi.fn() }));
afterEach(() => { cleanup(); motionPreference.reduced = false; });

it("places Android controls inside the phone and resets input on mode change", () => {
  const props = { analysis: { summary: { platform: "android" }, files: [], resources: [], diagnostics: [] }, slots: [], colors: {}, selections: {}, template: {}, templateId: "basic" } as unknown as Parameters<typeof PasscodePreview>[0];
  const { container } = render(<PasscodePreview {...props} />);
  const phone = container.querySelector("[data-passcode-device]") as HTMLElement;
  expect(phone).toBeTruthy();
  expect(within(phone).getByRole("group", { name: "잠금 방식" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "1 입력" }));
  expect(within(phone).getByLabelText("1자리 입력됨")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: /패턴/ }));
  expect(within(phone).getByText("잠금해제 패턴을 입력해주세요.")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "숫자" }));
  expect(within(phone).getByLabelText("0자리 입력됨")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "입력 상태 초기화" })).toBeNull();
});

it("hides the controls on iOS", () => {
  const props = { analysis: { summary: { platform: "ios" }, files: [], resources: [], diagnostics: [] }, slots: [], colors: {}, selections: {}, template: {}, templateId: "basic", deviceFrame: true } as unknown as Parameters<typeof PasscodePreview>[0];
  const { container } = render(<PasscodePreview {...props} />);
  const frame = container.querySelector("[data-preview-frame]") as HTMLElement;
  expect(frame.querySelector("[data-passcode-device]")).toBeTruthy();
  expect(within(frame).queryByRole("group", { name: "잠금 방식" })).toBeNull();
});

it("shows controls immediately with reduced motion", () => {
  motionPreference.reduced = true;
  const props = { analysis: { summary: { platform: "android" }, files: [], resources: [], diagnostics: [] }, slots: [], colors: {}, selections: {}, template: {}, templateId: "basic" } as unknown as Parameters<typeof PasscodePreview>[0];
  render(<PasscodePreview {...props} />);
  expect(screen.getByRole("group", { name: "잠금 방식" }).style.opacity).toBe("1");
});

it("clamps keyboard movement to the phone's upper area", () => {
  const props = { analysis: { summary: { platform: "android" }, files: [], resources: [], diagnostics: [] }, slots: [], colors: {}, selections: {}, template: {}, templateId: "basic" } as unknown as Parameters<typeof PasscodePreview>[0];
  const { container } = render(<PasscodePreview {...props} />);
  const phone = container.querySelector("[data-passcode-device]") as HTMLElement;
  const handle = screen.getByRole("button", { name: "잠금 방식 컨트롤 이동" });
  const controls = handle.parentElement!.parentElement!;
  Object.defineProperties(phone, { clientWidth: { value: 300 }, clientHeight: { value: 600 } });
  Object.defineProperties(controls, { offsetWidth: { value: 128 }, offsetHeight: { value: 48 } });
  vi.spyOn(phone, "getBoundingClientRect").mockReturnValue({ left: 0, top: 0 } as DOMRect);
  vi.spyOn(controls, "getBoundingClientRect").mockReturnValue({ left: 1000, top: 1000 } as DOMRect);
  fireEvent.keyDown(handle, { key: "ArrowRight" });
  expect(controls.style.left).toBe("172px");
  expect(controls.style.top).toBe("132px");
  fireEvent.keyDown(handle, { key: "Escape" });
  expect(controls.style.left).toBe("50%");
  handle.setPointerCapture = vi.fn();
  fireEvent.pointerDown(handle, { pointerId: 1, clientX: 0, clientY: 0 });
  fireEvent.pointerMove(handle, { pointerId: 1, clientX: -2000, clientY: -2000 });
  expect(controls.style.left).toBe("0px");
  expect(controls.style.top).toBe("0px");
  fireEvent.pointerUp(handle, { pointerId: 1 });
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
  expect(ring.previousElementSibling).toBeTruthy();
  expect(ring.className).toContain("pointer-events-none");
});
