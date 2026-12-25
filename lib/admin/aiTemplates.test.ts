import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { parseTemplateBody, publicTemplate, validateWebp } from "./aiTemplates";
const body = { slug: "sample", title: "강아지", promptKo: "귀여운 강아지", subjectHighlight: "강아지", styleTemplateId: null };
describe("AI template validation", () => {
  it.each(["constructor", "toString", "__proto__"])("rejects prototype key %s", key => {
    expect(() => parseTemplateBody({ ...body, [key]: "unexpected" })).toThrow("지원하지 않는 항목");
  });
  it("requires uploaded thumbnails to belong to the merged row slug", () => {
    const path = `ai-templates/sample/${"a".repeat(64)}.webp`;
    expect(parseTemplateBody({ ...body, thumbnailPath: path }).thumbnail_path).toBe(path);
    expect(() => parseTemplateBody({ ...body, thumbnailPath: path.replace("/sample/", "/other/") })).toThrow("슬러그");
    const previous = parseTemplateBody({ ...body, thumbnailPath: path });
    expect(() => parseTemplateBody({ slug: "renamed" }, previous)).toThrow("슬러그");
    expect(parseTemplateBody({ ...body, thumbnailPath: "/images/ai-templates/paper.webp" }).thumbnail_path).toContain("paper.webp");
  });
  it("permits unspecified styles and private drafts", () => {
    expect(parseTemplateBody(body)).toMatchObject({ is_public: false, style_template_id: null });
  });
  it.each([{ styleTemplateId: "../bad" }, { styleVersion: 1 }, { styleTemplateId: "fake-style", styleVersion: 0 }, { styleTemplateId: "fake-style", styleVersion: 1.5 }, { subjectHighlight: "고양이" }, { title: " " }, { promptKo: "가".repeat(501) }, { slug: "../bad" }, { sortOrder: 1.5 }, { is_public: "true" }, { is_public: true }, { thumbnailPath: "https://evil.test/a.webp" }])("rejects invalid values %j", change => {
    expect(() => parseTemplateBody({ ...body, ...change })).toThrow();
  });
  it("validates merged state on publish", () => {
    const previous = parseTemplateBody(body);
    expect(() => parseTemplateBody({ is_public: true }, previous)).toThrow("썸네일");
    expect(parseTemplateBody({ is_public: true, thumbnailPath: "/images/ai-templates/paper.webp" }, previous).is_public).toBe(true);
  });
  it("needs a published wording version before a styled card goes public, and drops the version with its style", () => {
    const styled = { ...body, styleTemplateId: "fake-style", thumbnailPath: "/images/ai-templates/paper.webp" };
    const draft = parseTemplateBody(styled);
    expect(() => parseTemplateBody({ is_public: true }, draft)).toThrow("그림체 문구 버전");
    const live = parseTemplateBody({ styleVersion: 2, is_public: true }, draft);
    expect(live).toMatchObject({ style_version: 2, is_public: true });
    expect(parseTemplateBody({ styleVersion: 1 }, live).style_version).toBe(1);
    expect(parseTemplateBody({ title: "새 제목" }, live).style_version).toBe(2);
    expect(() => parseTemplateBody({ styleTemplateId: "other-style" }, live)).toThrow("그림체 문구 버전");
    expect(parseTemplateBody({ styleTemplateId: "other-style", is_public: false }, live).style_version).toBeNull();
  });
  it("preserves cards but drops removed style hints and private fields", () => {
    const row = { ...parseTemplateBody(body), style_template_id: "../bad", style_version: 7 };
    const result = publicTemplate(row, null);
    expect(result.slug).toBe("sample");
    expect(result.styleTemplateId).toBeUndefined();
    expect(result).not.toHaveProperty("is_public");
    expect(result).not.toHaveProperty("style_version");
  });
  it("rejects spoofed or oversized uploads", () => {
    expect(() => validateWebp(new Uint8Array(20), "image/webp")).toThrow();
    expect(() => validateWebp(new Uint8Array(2097153), "image/webp")).toThrow();
    expect(() => validateWebp(new Uint8Array(20), "image/png")).toThrow();
  });
  it("accepts the existing static WebP thumbnails", () => {
    for (const name of ["handdrawn", "paper", "pixel", "glossy-3d", "silly-doodle"]) {
      expect(parseTemplateBody({ ...body, thumbnailPath: `/images/ai-templates/${name}.webp` }).thumbnail_path).toContain(name);
      expect(() => validateWebp(readFileSync(`public/images/ai-templates/${name}.webp`), "image/webp")).not.toThrow();
    }
  });
});
