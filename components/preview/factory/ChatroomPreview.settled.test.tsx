import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const loadNinePatchBlob = vi.hoisted(() => vi.fn());
const drawBubble = vi.hoisted(() => vi.fn());
vi.mock("@/lib/theme/android/ninepatch", async (original) => ({ ...(await original<object>()), loadNinePatchBlob }));
vi.mock("@/lib/theme/preview/bubbleCanvas", async (original) => ({ ...(await original<object>()), drawBubble }));

import { createThemeProjectAnalysis } from "@/lib/theme/project/diagnostics";
import { getThemeSlots, getThemeTemplate } from "@/lib/theme/templates";
import { ChatroomPreview } from "./ChatroomPreview";

const ctx = new Proxy({ measureText: (text: string) => ({ width: text.length * 30 }) }, {
  get: (target, key) => Reflect.get(target, key) ?? vi.fn(),
  set: (target, key, value) => Reflect.set(target, key, value),
});

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(ctx as never);
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("chatroom scene settled", () => {
  it("말풍선을 받지 못하면 빈 캔버스로 두지 않고 기본 말풍선을 그린 뒤 완료로 알린다", async () => {
    let fail: (error: Error) => void = () => {};
    const pending = new Promise<never>((_resolve, reject) => { fail = reject; });
    pending.catch(() => {});
    loadNinePatchBlob.mockReturnValue(pending);
    const template = getThemeTemplate("basic");
    const slots = getThemeSlots("android").filter((slot) => slot.role.startsWith("bubble_"));
    const uploads = Object.fromEntries(slots.map((slot) => [slot.id, [{ id: slot.id, file: new File(["x"], `${slot.id}.png`, { type: "image/png" }) }]]));
    const selections = Object.fromEntries(slots.map((slot) => [slot.id, slot.id]));
    const analysis = createThemeProjectAnalysis(template, "android", slots, uploads as never, {}, selections);
    const onSceneSettled = vi.fn();
    render(<ChatroomPreview platform="android" slots={slots} analysis={analysis} template={template} templateId="basic" colors={{}} selections={selections} bubbleEdits={{}} onSceneSettled={onSceneSettled} />);
    await waitFor(() => expect(loadNinePatchBlob).toHaveBeenCalled());
    expect(drawBubble).not.toHaveBeenCalled();
    expect(onSceneSettled).not.toHaveBeenCalledWith(true);
    fail(new Error("broken"));
    await waitFor(() => expect(onSceneSettled).toHaveBeenLastCalledWith(true));
    expect(drawBubble.mock.calls.at(-1)![1].asset).toBeNull();
  });
});
