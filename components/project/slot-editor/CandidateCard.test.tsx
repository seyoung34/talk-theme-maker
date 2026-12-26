import * as Tooltip from "@radix-ui/react-tooltip";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { SlotCandidate } from "@/components/project/projectModel";
import { CandidateCard, CompactCandidateCard } from "./CandidateCard";

afterEach(cleanup);
const candidate = (selected: boolean): SlotCandidate => ({ id: "u", title: "업로드 이미지", status: "a.png", active: selected, selected, source: "upload" });

it.each([["데스크탑", false], ["모바일", true]])("%s: 선택된 업로드에는 삭제 버튼을 그리지 않는다", (_label, compact) => {
  const card = (selected: boolean) => compact
    ? <CompactCandidateCard candidate={candidate(selected)} expanded={false} removable compactCardClassName="" previewAspectClassName="" layoutKind="image" onApply={vi.fn()} onRemove={vi.fn()} />
    : <Tooltip.Provider><CandidateCard candidate={candidate(selected)} layoutKind="image" onApply={vi.fn()} onRemove={vi.fn()} /></Tooltip.Provider>;
  const { rerender } = render(card(false));
  expect(screen.getByRole("button", { name: /삭제$/ })).toBeTruthy();
  rerender(card(true));
  expect(screen.queryByRole("button", { name: /삭제$/ })).toBeNull();
});
