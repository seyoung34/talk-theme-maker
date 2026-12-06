import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { SplashComposeControl } from "./SplashComposeControl";
import type { ThemeAssetSlot, ThemeTemplate } from "@/lib/theme/templates";

const mocks = vi.hoisted(() => ({ sources: new Map<string, File>(), compose: vi.fn() }));
vi.mock("./projectModel", () => ({
  getSelectedUpload: (slot: ThemeAssetSlot) => mocks.sources.has(slot.role) ? { file: mocks.sources.get(slot.role) } : undefined,
  buildSlotCandidates: () => [],
}));
vi.mock("@/lib/theme/engineResult/compose/dom/composeAndroidArtwork", () => ({ composeAndroidSplashes: mocks.compose }));
const slot = (role: string) => ({ id: `android-${role}`, role, platform: "android", kind: "image" }) as ThemeAssetSlot;
const roles = ["main_background", "tab_icon_friends", "tab_icon_chats", "tab_icon_now", "tab_icon_more"];
const props = { slot: slot("splash"), slots: roles.map(slot), uploads: {}, selections: {}, colors: {}, templateId: "basic" as const, template: {} as ThemeTemplate, adminAssets: [], onUpload: vi.fn() };
beforeEach(() => { vi.clearAllMocks(); mocks.sources.clear(); });
afterEach(cleanup);
it("explains missing background and insufficient tab icons", async () => {
  render(<SplashComposeControl {...props} />);
  fireEvent.click(screen.getByRole("button"));
  expect(await screen.findByRole("status")).toHaveTextContent("배경 이미지를 먼저 선택");
  mocks.sources.set("main_background", new File(["bg"], "bg.png"));
  fireEvent.click(screen.getByRole("button"));
  await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("4개 이상"));
  expect(props.onUpload).not.toHaveBeenCalled();
});
it.each(["splash", "splash_landscape"])("stores %s as the selected slot upload File", async role => {
  roles.forEach(role => mocks.sources.set(role, new File([role], `${role}.png`)));
  mocks.compose.mockResolvedValue([new Blob(["portrait"]), new Blob(["landscape"])]);
  const target = slot(role);
  render(<SplashComposeControl {...props} slot={target} />);
  fireEvent.click(screen.getByRole("button"));
  await waitFor(() => expect(props.onUpload).toHaveBeenCalledWith(target, [expect.any(File)]));
  const result = props.onUpload.mock.calls[0][1][0] as File;
  expect(result.name).toBe(`${role}.png`);
  expect(result.type).toBe("image/png");
  expect(result.size).toBe(role === "splash" ? 8 : 9);
});
it("reports composition failure without replacing the current upload", async () => {
  roles.forEach(role => mocks.sources.set(role, new File([role], `${role}.png`)));
  mocks.compose.mockRejectedValue(new Error("이미지 디코딩 실패"));
  render(<SplashComposeControl {...props} />);
  fireEvent.click(screen.getByRole("button"));
  expect(await screen.findByRole("status")).toHaveTextContent("이미지 디코딩 실패");
  expect(props.onUpload).not.toHaveBeenCalled();
});
