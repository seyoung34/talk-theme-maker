import { describe, expect, it } from "vitest";
import { exportStyleFile, importStyleFile, parseStyleDefinition, serializeStyle } from "./aiStyles";

// Invented wording only: this repository is public.
const valid = { planDirection: "fake plan", ownWords: ["가짜", "fake"] };
const sheet = { subject: "a", scenes: "b", states: "c", drawing: "d" };
const paths = (value: unknown) => { const result = parseStyleDefinition(value); return result.ok ? [] : result.issues.map(issue => issue.path); };

describe("style definition rules", () => {
  it("accepts every field at its limit and trims only the ends", () => {
    const full = { planDirection: "a".repeat(3000), fixedSentence: "b".repeat(450), ownWords: Array.from({ length: 40 }, (_, i) => `단어${i}`), tabSheet: { subject: "s".repeat(200), scenes: "s".repeat(1500), states: "s".repeat(1500), drawing: "s".repeat(1500) }, squareBubbles: true, pixelBlocks: false };
    expect(parseStyleDefinition(full)).toEqual({ ok: true, definition: full });
    expect(parseStyleDefinition({ ...valid, planDirection: "  two  words ’ ' " })).toMatchObject({ definition: { planDirection: "two  words ’ '" } });
  });
  it.each([
    [{ planDirection: "" }, "planDirection"], [{ planDirection: "a".repeat(3001) }, "planDirection"], [{ planDirection: 1 }, "planDirection"],
    [{ planDirection: "a\nb" }, "planDirection"], [{ planDirection: "a\tb" }, "planDirection"], [{ planDirection: "</template>" }, "planDirection"], [{ planDirection: "a\ue000b" }, "planDirection"], [{ planDirection: "a\u2028b" }, "planDirection"],
    [{ fixedSentence: "" }, "fixedSentence"], [{ fixedSentence: "a".repeat(451) }, "fixedSentence"],
    [{ ownWords: [] }, "ownWords"], [{ ownWords: ["fake", " fake "] }, "ownWords"], [{ ownWords: ["a".repeat(31)] }, "ownWords"], [{ ownWords: Array.from({ length: 41 }, (_, i) => `w${i}`) }, "ownWords"],
    [{ tabSheet: { ...sheet, states: undefined } }, "tabSheet.states"], [{ tabSheet: { ...sheet, extra: "x" } }, "tabSheet"], [{ tabSheet: null }, "tabSheet"],
    [{ squareBubbles: "true" }, "squareBubbles"], [{ version: 3 }, ""], [{ fixedSentance: "typo" }, ""],
  ])("rejects %j", (change, path) => { expect(paths({ ...valid, ...change })).toContain(path); });
  it("treats words that differ only by case as different, as the engine contract does", () => {
    expect(paths({ ...valid, ownWords: ["3D", "3d"] })).toEqual([]);
  });
  it("never repeats the wording in an issue", () => {
    expect(JSON.stringify(parseStyleDefinition({ ...valid, planDirection: "FAKE SECRET <b>" }))).not.toContain("FAKE SECRET");
  });
  it("always sends the id and version it was asked for", () => {
    expect(JSON.parse(serializeStyle("fake-style", 4, { ...valid, id: "other", version: 9, schema: 2 }))).toEqual({ ...valid, schema: 1, id: "fake-style", version: 4 });
  });
});

describe("style JSON files", () => {
  it("round-trips through export and import", () => {
    const definition = { ...valid, tabSheet: sheet, squareBubbles: true };
    expect(importStyleFile(`\ufeff${exportStyleFile("fake-style", definition)}`, "fake-style")).toEqual(definition);
  });
  it.each([
    ["{", "JSON"], [JSON.stringify([]), "형식"], [JSON.stringify({ schema: 2, id: "fake-style", definition: valid }), "버전"],
    [JSON.stringify({ schema: 1, id: "other", definition: valid }), "ID"], [JSON.stringify({ schema: 1, id: "fake-style", definition: {} }), "planDirection"],
    [JSON.stringify({ schema: 1, id: "fake-style", definition: valid, extra: 1 }), "형식"],
  ])("rejects %s", (source, message) => { expect(() => importStyleFile(source, "fake-style")).toThrow(message); });
});
