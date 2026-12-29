// @vitest-environment happy-dom
import { useCallback, useRef, useState } from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { HeaderNotice } from "@/components/project/HeaderNotice";
import type { ProjectNotice } from "@/components/project/editorTypes";
import { useRevisionColorNotice } from "./useRevisionColorNotice";
import { autoMainPaletteCandidateId } from "@/lib/theme/autoColor";
import { createEmptyRoleDraft, projectDraftToPlatform } from "@/lib/theme/role/projection";
import { getThemeSlots, getThemeTemplate } from "@/lib/theme/templates";
import { useDraftUndo, type RunWithUndo } from "./useDraftUndo";
import { useEditorNotice } from "./useEditorNotice";

const immediateUndo: RunWithUndo = (_message, run) => run();

vi.mock("@/components/project/autoColorRecommendations", () => ({ resolveEditorColors: async (input: { colors: unknown; candidateSelections: unknown }) => ({ colors: input.colors, candidateSelections: input.candidateSelections }) }));

it("offers to pin only the changed surrounding automatic colors", async () => {
  const before = createEmptyRoleDraft();
  before.colors.main_title_color = "#111111";
  before.selections.main_title_color = autoMainPaletteCandidateId;
  before.setBy = { main_title_color: "auto" };
  const after = { ...before, colors: { ...before.colors, main_title_color: "#eeeeee", chat_background_color: "#abcdef" } };
  let current = projectDraftToPlatform(after, "android").draft;
  const slots = getThemeSlots("android");
  const title = slots.find(slot => slot.role === "main_title_color")!;
  const replaceDraft = vi.fn((next) => { current = next; });
  function Harness() {
    const [notice, setNotice] = useState<ProjectNotice | null>(null);
    const onApplied = useRevisionColorNotice({ platform: "android", templateId: "basic", template: getThemeTemplate("basic"), slots, draft: current, getDraft: () => current, replaceDraft, runWithUndo: immediateUndo, setNotice, scope: "test" });
    return <><button onClick={() => onApplied(before, after, ["chat_background_color"])}>apply</button>{notice && <HeaderNotice notice={notice} onDismiss={() => setNotice(null)} />}</>;
  }
  render(<Harness />);
  fireEvent.click(screen.getByText("apply"));
  await screen.findByText("어울리는 주변 색도 함께 맞췄어요.");
  expect(screen.getByRole("button", { name: "확인" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "선택한 곳만 변경" }));
  await waitFor(() => expect(replaceDraft).toHaveBeenCalledOnce());
  expect(current.colors[title.id]).toBe("#111111");
  expect(current.candidateSelections[title.id]).not.toBe(autoMainPaletteCandidateId);
  expect(current.setBy?.main_title_color).toBe("operator");
  expect(screen.queryByText("어울리는 주변 색도 함께 맞췄어요.")).toBeNull();
});

it("does not announce unchanged surrounding colors", async () => {
  const before = createEmptyRoleDraft();
  let current = projectDraftToPlatform(before, "android").draft;
  const slots = getThemeSlots("android");
  const replaceDraft = vi.fn((next) => { current = next; });
  function Harness() {
    const [notice, setNotice] = useState<ProjectNotice | null>(null);
    const onApplied = useRevisionColorNotice({ platform: "android", templateId: "basic", template: getThemeTemplate("basic"), slots, draft: current, getDraft: () => current, replaceDraft, runWithUndo: immediateUndo, setNotice, scope: "test" });
    return <><button onClick={() => onApplied(before, before, ["chat_background"])}>apply</button>{notice && <HeaderNotice notice={notice} onDismiss={() => setNotice(null)} />}</>;
  }
  render(<Harness />);
  await act(async () => { fireEvent.click(screen.getByText("apply")); });
  expect(screen.queryByText("어울리는 주변 색도 함께 맞췄어요.")).toBeNull();
  expect(replaceDraft).not.toHaveBeenCalled();
});

it("confirmation keeps the automatically adjusted colors", async () => {
  const before = createEmptyRoleDraft();
  before.colors.main_title_color = "#111111";
  before.selections.main_title_color = autoMainPaletteCandidateId;
  const after = { ...before, colors: { ...before.colors, main_title_color: "#eeeeee" } };
  const current = projectDraftToPlatform(after, "android").draft;
  const slots = getThemeSlots("android");
  const replaceDraft = vi.fn();
  function Harness() {
    const [notice, setNotice] = useState<ProjectNotice | null>(null);
    const onApplied = useRevisionColorNotice({ platform: "android", templateId: "basic", template: getThemeTemplate("basic"), slots, draft: current, getDraft: () => current, replaceDraft, runWithUndo: immediateUndo, setNotice, scope: "test" });
    return <><button onClick={() => onApplied(before, after, ["chat_background"])}>apply</button>{notice && <HeaderNotice notice={notice} onDismiss={() => setNotice(null)} />}</>;
  }
  render(<Harness />);
  fireEvent.click(screen.getByText("apply"));
  await screen.findByText("어울리는 주변 색도 함께 맞췄어요.");
  fireEvent.click(screen.getByRole("button", { name: "확인" }));
  expect(replaceDraft).not.toHaveBeenCalled();
  expect(screen.queryByText("어울리는 주변 색도 함께 맞췄어요.")).toBeNull();
});

it("does not restore over a later user edit", async () => {
  const before = createEmptyRoleDraft();
  before.colors.main_title_color = "#111111";
  before.selections.main_title_color = autoMainPaletteCandidateId;
  const after = { ...before, colors: { ...before.colors, main_title_color: "#eeeeee" } };
  let current = projectDraftToPlatform(after, "android").draft;
  const slots = getThemeSlots("android");
  const replaceDraft = vi.fn();
  function Harness() {
    const [notice, setNotice] = useState<ProjectNotice | null>(null);
    const onApplied = useRevisionColorNotice({ platform: "android", templateId: "basic", template: getThemeTemplate("basic"), slots, draft: current, getDraft: () => current, replaceDraft, runWithUndo: immediateUndo, setNotice, scope: "test" });
    return <><button onClick={() => onApplied(before, after, ["chat_background"])}>apply</button>{notice && <HeaderNotice notice={notice} onDismiss={() => setNotice(null)} />}</>;
  }
  render(<Harness />);
  fireEvent.click(screen.getByText("apply"));
  await screen.findByText("어울리는 주변 색도 함께 맞췄어요.");
  current = { ...current, themeMode: "dark" };
  fireEvent.click(screen.getByRole("button", { name: "선택한 곳만 변경" }));
  expect(replaceDraft).not.toHaveBeenCalled();
});

it("can undo the pin and dismisses the banner on later edits and scope changes", async () => {
  const before = createEmptyRoleDraft();
  before.colors.main_title_color = "#111111";
  before.selections.main_title_color = autoMainPaletteCandidateId;
  const after = { ...before, colors: { ...before.colors, main_title_color: "#eeeeee" } };
  const initial = projectDraftToPlatform(after, "android").draft;
  const slots = getThemeSlots("android");
  const title = slots.find(slot => slot.role === "main_title_color")!;
  function Harness({ scope }: { scope: string }) {
    const [draft, setDraft] = useState(initial);
    const draftRef = useRef(draft);
    const getDraft = useCallback(() => draftRef.current, []);
    const replaceDraft = useCallback((next: typeof initial) => { draftRef.current = next; setDraft(next); }, []);
    const { notice, setNotice, dismissNotice, undoRef, clearAutoColorUndo, announce } = useEditorNotice(scope);
    const runWithUndo = useDraftUndo({ getDraft, replaceDraft, setNotice, undoRef, clearAutoColorUndo, announce, onRestored: () => {} });
    const onApplied = useRevisionColorNotice({ platform: "android", templateId: "basic", template: getThemeTemplate("basic"), slots, draft, getDraft, replaceDraft, runWithUndo, setNotice, scope });
    return <><button onClick={() => onApplied(before, after, ["chat_background"])}>apply</button><button onClick={() => replaceDraft({ ...getDraft(), themeMode: "dark" })}>edit</button><output>{draft.colors[title.id]}</output>{notice && <HeaderNotice notice={notice} onDismiss={dismissNotice} />}</>;
  }
  const view = render(<Harness scope="one" />);
  fireEvent.click(screen.getByText("apply"));
  await screen.findByText("어울리는 주변 색도 함께 맞췄어요.");
  fireEvent.click(screen.getByRole("button", { name: "선택한 곳만 변경" }));
  expect(screen.getByText("#111111")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "실행 취소" }));
  expect(screen.getByText("#eeeeee")).toBeTruthy();
  fireEvent.click(screen.getByText("apply"));
  await screen.findByText("어울리는 주변 색도 함께 맞췄어요.");
  fireEvent.click(screen.getByText("edit"));
  expect(screen.queryByText("어울리는 주변 색도 함께 맞췄어요.")).toBeNull();
  view.unmount();
  const next = render(<Harness scope="one" />);
  fireEvent.click(screen.getByText("apply"));
  await screen.findByText("어울리는 주변 색도 함께 맞췄어요.");
  next.rerender(<Harness scope="two" />);
  expect(screen.queryByText("어울리는 주변 색도 함께 맞췄어요.")).toBeNull();
});

it.each([false, true])("shows the second revision notice after the first is %s", async (confirmFirst) => {
  const initial = createEmptyRoleDraft();
  initial.selections.main_title_color = autoMainPaletteCandidateId;
  initial.colors.main_title_color = "#444444";
  initial.colors.chat_background_color = "#010101";
  const first = { ...initial, colors: { ...initial.colors, main_title_color: "#777777", chat_background_color: "#020202" } };
  const second = { ...first, colors: { ...first.colors, main_title_color: "#eeeeee", chat_background_color: "#030303" } };
  const slots = getThemeSlots("android");
  const title = slots.find(slot => slot.role === "main_title_color")!;
  function Harness() {
    const [draft, setDraft] = useState(projectDraftToPlatform(initial, "android").draft);
    const draftRef = useRef(draft);
    const getDraft = useCallback(() => draftRef.current, []);
    const replaceDraft = useCallback((next: typeof draft) => { draftRef.current = next; setDraft(next); }, []);
    const { notice, setNotice, dismissNotice } = useEditorNotice("test");
    const onApplied = useRevisionColorNotice({ platform: "android", templateId: "basic", template: getThemeTemplate("basic"), slots, draft, getDraft, replaceDraft, runWithUndo: immediateUndo, setNotice, scope: "test" });
    return <><button onClick={() => { replaceDraft(projectDraftToPlatform(first, "android").draft); onApplied(initial, first, ["chat_background_color"]); }}>first</button><button onClick={() => { replaceDraft(projectDraftToPlatform(second, "android").draft); onApplied(first, second, ["chat_background_color"]); }}>second</button><output>{draft.colors[title.id]}</output>{notice && <HeaderNotice notice={notice} onDismiss={dismissNotice} />}</>;
  }
  render(<Harness />);
  fireEvent.click(screen.getByText("first"));
  await screen.findByText("어울리는 주변 색도 함께 맞췄어요.");
  if (confirmFirst) fireEvent.click(screen.getByRole("button", { name: "확인" }));
  fireEvent.click(screen.getByText("second"));
  await screen.findByText("어울리는 주변 색도 함께 맞췄어요.");
  fireEvent.click(screen.getByRole("button", { name: "선택한 곳만 변경" }));
  expect(screen.getByText("#777777")).toBeTruthy();
});
