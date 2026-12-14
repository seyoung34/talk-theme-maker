import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useImageDropAndPaste } from "./useImageDropAndPaste";
import { getThemeSlots } from "@/lib/theme/templates";

afterEach(() => { cleanup(); vi.useRealTimers(); });
const slot = getThemeSlots("android").find(item => item.kind !== "color")!;
function Harness({ enabled, onFiles }: { enabled: boolean; onFiles: Parameters<typeof useImageDropAndPaste>[0]["onFiles"] }) {
 const { dropZoneProps, pasteFeedback, dragActive } = useImageDropAndPaste({ slot, enabled, onFiles });
 return <div data-testid="zone" {...dropZoneProps}>{pasteFeedback ? "pasted" : dragActive ? "drag" : "idle"}</div>;
}
it("uploads one supported pasted image, clears feedback, and removes its listener", () => {
 vi.useFakeTimers();
 const onFiles = vi.fn();
 const view = render(<Harness enabled onFiles={onFiles} />);
 const file = new File(["png"], "paste.png", { type: "image/png" });
 fireEvent.paste(window, { clipboardData: { files: [file], items: [] } });
 expect(onFiles).toHaveBeenCalledWith(slot, [file]);
 expect(screen.getByTestId("zone")).toHaveTextContent("pasted");
 act(() => vi.advanceTimersByTime(2200));
 expect(screen.getByTestId("zone")).toHaveTextContent("idle");
 view.unmount();
 fireEvent.paste(window, { clipboardData: { files: [file], items: [] } });
 expect(onFiles).toHaveBeenCalledTimes(1);
});
it("does not consume paste or drops in an inactive viewport", () => {
 const onFiles = vi.fn();
 render(<Harness enabled={false} onFiles={onFiles} />);
 const file = new File(["png"], "paste.png", { type: "image/png" });
 fireEvent.paste(window, { clipboardData: { files: [file], items: [] } });
 fireEvent.drop(screen.getByTestId("zone"), { dataTransfer: { files: [file] } });
 expect(onFiles).not.toHaveBeenCalled();
});
it("shares drag feedback and drop upload", () => {
 const onFiles = vi.fn();
 render(<Harness enabled onFiles={onFiles} />);
 const zone = screen.getByTestId("zone");
 fireEvent.dragEnter(zone);
 expect(zone).toHaveTextContent("drag");
 const files = [new File(["png"], "drop.png", { type: "image/png" })];
 fireEvent.drop(zone, { dataTransfer: { files } });
 expect(onFiles).toHaveBeenCalledWith(slot, files);
 expect(zone).toHaveTextContent("idle");
});
