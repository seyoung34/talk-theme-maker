import { describe, expect, it } from "vitest";
import { createRoleDraftSignature, createRoleEditorSignature } from "@/components/project/draftSignature";
import { autoMainPaletteCandidateId } from "@/lib/theme/autoColor";
import { createEmptyRoleDraft, type RoleDraft } from "@/lib/theme/role/projection";

const file = (name: string, size = 3) => new File([new Uint8Array(size)], name, { type: "image/png", lastModified: 1_700_000_000_000 });

function withUpload(draft: RoleDraft, role: "chat_background", id: string, source: "user" | "template" = "user"): RoleDraft {
  return { ...draft, uploads: { ...draft.uploads, [role]: [{ id, file: file(`${id}.png`), source }] } };
}

describe("createRoleDraftSignature", () => {
  it("같은 내용이면 키 삽입 순서가 달라도 같은 서명이다", () => {
    const a = { ...createEmptyRoleDraft(), colors: { main_title_color: "#111111", chat_background_color: "#222222" } };
    const b = { ...createEmptyRoleDraft(), colors: { chat_background_color: "#222222", main_title_color: "#111111" } };
    expect(createRoleDraftSignature(a)).toBe(createRoleDraftSignature(b));
  });

  it("색·업로드·선택·말풍선·숨겨진 role 값 변경을 변경으로 잡는다", () => {
    const base = createEmptyRoleDraft();
    const signature = createRoleDraftSignature(base);
    expect(createRoleDraftSignature({ ...base, colors: { main_title_color: "#111111" } })).not.toBe(signature);
    expect(createRoleDraftSignature(withUpload(base, "chat_background", "chat_background:upload:1"))).not.toBe(signature);
    expect(createRoleDraftSignature({ ...base, selections: { chat_background: "chat_background:base" } })).not.toBe(signature);
    expect(createRoleDraftSignature({ ...base, bubble: { ...base.bubble, flipX: { bubble_me_1: true } } })).not.toBe(signature);
    // 한쪽 플랫폼에만 있는 role(예: Android 전용 main_header_color)도 서명에 들어간다.
    expect(createRoleDraftSignature({ ...base, colors: { main_header_color: "#334455" } })).not.toBe(signature);
    expect(createRoleDraftSignature({ ...base, shadow: { main_title_color: { role: "main_title_color", value: "#FF000000" } as never } })).not.toBe(signature);
  });

  it("업로드 교체·삭제를 변경으로 잡고, 원격 템플릿 로딩(source: template)은 변경으로 세지 않는다", () => {
    const one = withUpload(createEmptyRoleDraft(), "chat_background", "chat_background:upload:1");
    const replaced = withUpload(createEmptyRoleDraft(), "chat_background", "chat_background:edited:2");
    expect(createRoleDraftSignature(replaced)).not.toBe(createRoleDraftSignature(one));
    expect(createRoleDraftSignature(createEmptyRoleDraft())).not.toBe(createRoleDraftSignature(one));
    expect(createRoleDraftSignature(withUpload(createEmptyRoleDraft(), "chat_background", "remote", "template"))).toBe(createRoleDraftSignature(createEmptyRoleDraft()));
  });

  it("자동 팔레트가 쓴 색은 변경으로 세지 않고, 선택이 수동으로 바뀌면 그 색이 서명에 들어간다", () => {
    const base = { ...createEmptyRoleDraft(), selections: { main_title_color: autoMainPaletteCandidateId } };
    const auto = { ...base, colors: { main_title_color: "#111111" } };
    expect(createRoleDraftSignature(auto)).toBe(createRoleDraftSignature(base));
    const manual = { ...auto, selections: { main_title_color: "main_title_color:base" } };
    expect(createRoleDraftSignature(manual)).not.toBe(createRoleDraftSignature(base));
  });

  it("활성 플랫폼은 서명에 들어가지 않는다 — 시그니처는 정본만의 함수다", () => {
    // 같은 정본이면 어느 플랫폼 뷰에서 계산했든 같다(입력에 플랫폼이 없다).
    const draft = { ...createEmptyRoleDraft(), colors: { main_title_color: "#111111" } };
    expect(createRoleDraftSignature(draft)).toBe(createRoleDraftSignature(structuredClone(draft)));
  });

  it("관리자 메타데이터 서명을 슬롯 키 판과 같은 방식으로 합친다", () => {
    const draft = createEmptyRoleDraft();
    const metadata = { title: "a", description: "", tags: "", status: "draft" as const, visibility: "private" as const, pricingType: "free" as const, priceAmount: "", creditCost: "" };
    expect(createRoleEditorSignature(draft, null)).toBe(`${createRoleDraftSignature(draft)}|`);
    expect(createRoleEditorSignature(draft, metadata)).not.toBe(createRoleEditorSignature(draft, { ...metadata, title: "b" }));
  });
});
