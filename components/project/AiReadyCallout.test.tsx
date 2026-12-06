import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { AiReadyCallout } from "./AiReadyCallout";
afterEach(cleanup);
it("dismisses once per revision and consumes results seen while open", () => {
 const onOpen = vi.fn();
 const view = render(<AiReadyCallout resultKey="job:1" open={false} onOpen={onOpen} />);
 fireEvent.click(screen.getByLabelText("AI 준비 알림 닫기"));
 view.rerender(<AiReadyCallout resultKey="job:1" open={false} onOpen={onOpen} />);
 expect(screen.queryByRole("status")).toBeNull();
 view.rerender(<AiReadyCallout resultKey="job:2" open={false} onOpen={onOpen} />);
 fireEvent.click(screen.getByText("AI 에셋이 준비됐어요"));
 expect(onOpen).toHaveBeenCalledOnce();
 view.rerender(<AiReadyCallout resultKey="job:3" open={true} onOpen={onOpen} />);
 view.rerender(<AiReadyCallout resultKey="job:3" open={false} onOpen={onOpen} />);
 expect(screen.queryByRole("status")).toBeNull();
});
