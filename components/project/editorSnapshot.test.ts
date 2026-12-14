import { describe, expect, it } from "vitest";
import type { ActiveSystemTemplate } from "@/components/project/editorTypes";
import { buildEditorSnapshot, toAutosaveInput, toRecoveryInput, type EditorSnapshotInput } from "@/components/project/editorSnapshot";
import { createInitialThemeDraft } from "@/lib/theme/project/draft";

function input(overrides: Partial<EditorSnapshotInput> = {}): EditorSnapshotInput {
  return {
    mode: "user",
    templateId: "basic",
    platform: "android",
    templateName: "내 작업",
    activeUserTemplate: null,
    activeSystemTemplate: null,
    systemTemplateBundleId: null,
    sourceSystemTemplateBundleId: null,
    activeSection: "main",
    activeGroup: "background",
    selectedSlotId: undefined,
    systemTemplateMetadata: null,
    draft: createInitialThemeDraft("android", "basic"),
    roleDraft: undefined,
    aiProject: undefined,
    ...overrides,
  };
}

const systemTemplate: ActiveSystemTemplate = { id: "sys-1", title: "봄", tags: ["a"], status: "draft", visibility: "private", pricingType: "free", createdAt: 1 };

describe("buildEditorSnapshot", () => {
  it("null은 undefined로, bundleId가 없는 시스템 템플릿은 id를 bundleId로 채운다", () => {
    const snapshot = buildEditorSnapshot(input({ activeSystemTemplate: { ...systemTemplate }, systemTemplateBundleId: null }));
    expect(snapshot.activeSystemTemplate?.bundleId).toBe("sys-1");
    expect(snapshot.systemTemplateBundleId).toBeUndefined();
    expect(snapshot.activeUserTemplate).toBeUndefined();
    expect(snapshot.sourceSystemTemplateBundleId).toBeUndefined();
    expect(snapshot.systemTemplateMetadata).toBeUndefined();
  });

  it("이미 있는 bundleId는 덮어쓰지 않는다", () => {
    const snapshot = buildEditorSnapshot(input({ activeSystemTemplate: { ...systemTemplate, bundleId: "bundle-9" } }));
    expect(snapshot.activeSystemTemplate?.bundleId).toBe("bundle-9");
  });
});

describe("저장 레코드 입력은 키 구성이 기존과 같다", () => {
  const snapshot = buildEditorSnapshot(input({
    activeUserTemplate: { id: "u1", name: "내 템플릿", createdAt: 1 },
    activeSystemTemplate: { ...systemTemplate },
    systemTemplateBundleId: "bundle-1",
    sourceSystemTemplateBundleId: "bundle-0",
    selectedSlotId: "slot-1",
  }));

  it("자동 저장", () => {
    const record = toAutosaveInput(snapshot);
    expect(Object.keys(record).sort()).toEqual(["aiProject", "draft", "editor", "mode", "roleDraft", "source"]);
    expect(Object.keys(record.source).sort()).toEqual(["activeSystemTemplate", "activeUserTemplate", "platform", "sourceSystemTemplateBundleId", "systemTemplateBundleId", "templateId", "templateName"]);
    expect(Object.keys(record.editor).sort()).toEqual(["activeGroup", "activeSection", "selectedSlotId", "systemTemplateMetadata"]);
    expect(record.draft).toBe(snapshot.draft);
    expect(record.source.templateName).toBe("내 작업");
  });

  it("복구 초안은 편집 값 11개만 싣고 themeMode·setBy는 싣지 않는다", () => {
    const record = toRecoveryInput(snapshot, "login_required", { exportMode: "apk", name: "테마" });
    expect(Object.keys(record).sort()).toEqual(["aiProject", "draft", "editor", "exportOptions", "resume", "roleDraft"]);
    expect(Object.keys(record.editor).sort()).toEqual(["activeGroup", "activeSection", "activeSystemTemplate", "activeUserTemplate", "mode", "platform", "selectedSlotId", "sourceSystemTemplateBundleId", "systemTemplateBundleId", "templateId"]);
    expect(Object.keys(record.draft).sort()).toEqual([
      "bubbleDecorationSources", "bubbleDesigns", "bubbleFlipX", "bubbleGeometry", "bubbleInsets", "bubbleMarkers", "bubbleStretch",
      "candidateSelections", "colors", "remoteUploadRefs", "uploads",
    ]);
    expect(record.resume).toEqual({ reason: "login_required" });
    expect(record.editor.activeSystemTemplate?.bundleId).toBe("sys-1");
  });
});
