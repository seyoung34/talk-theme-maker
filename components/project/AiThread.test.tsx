import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { AiThread } from "./AiThread";
afterEach(cleanup);
it("shows persisted version charge and decision and reopens that exact version", () => {
 const version = {revisionId:"r2",manifestRevision:3,baseManifestRevision:1,instruction:"배경 수정",targets:["background"],outcome:"partial" as const,chargedCredits:0,isFree:false,decision:"dismissed" as const,createdAt:"2026-12-19T00:00:00Z"};
 const onVersion=vi.fn(); render(<AiThread entries={[]} versions={[version]} onVersion={onVersion}/>);
 expect(screen.getByText(/자동 환불/)).toBeTruthy();expect(screen.getByText(/적용 안 함/)).toBeTruthy();
 fireEvent.click(screen.getByRole("button",{name:"이 버전 다시 보기/적용"}));expect(onVersion).toHaveBeenCalledWith(version);
});
