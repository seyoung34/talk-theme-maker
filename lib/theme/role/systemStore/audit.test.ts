import { describe, expect, it } from "vitest";
import { auditSystemTemplates, formatAuditReport } from "@/lib/theme/role/systemStore/audit";
import { deepFreeze, makeRow, squareGeometry, type RowSpec } from "@/lib/theme/role/systemStore/testFixtures";

const bundle = (id: string, title: string, status = "published", visibility = "public") => ({ id, title, status, visibility });
const pair = (bundleId: string, android: RowSpec, ios: RowSpec) => [
  makeRow("android", { ...android, bundleId, id: `${bundleId}-a` }),
  makeRow("ios", { ...ios, bundleId, id: `${bundleId}-i` }),
];

/** 합성 덤프: 같은 bundle / 색·이미지가 다른 bundle / 한쪽 variant만 있는 bundle / 종류 불일치만 있는 bundle. */
function dump() {
  return {
    bundles: [bundle("b-same", "같은 템플릿"), bundle("b-diff", "다른 템플릿"), bundle("b-single", "한쪽만", "draft", "private"), bundle("b-bubble", "말풍선만")],
    variants: [
      ...pair("b-same", { colors: { main_title_color: "#FF111111" } }, { colors: { main_title_color: "#FF111111" } }),
      ...pair(
        "b-diff",
        { colors: { main_title_color: "#FFAAAAAA" }, images: { main_background: [{ n: "a", catalog: { assetId: "SECRET-ASSET-A" } }], chat_background: [{ n: "c", catalog: { assetId: "CB" }, size: 100 }] } },
        { colors: { main_title_color: "#FFBBBBBB" }, images: { main_background: [{ n: "i", catalog: { assetId: "SECRET-ASSET-B" }, size: 50 }], chat_background: [{ n: "d", catalog: { assetId: "CB2" }, size: 200 }] } },
      ),
      makeRow("android", { bundleId: "b-single", id: "b-single-a", colors: { main_header_color: "#FF010101" } }),
      ...pair(
        "b-bubble",
        { images: { bubble_me_1: [{ n: "b", storagePath: "system-templates/SECRET-PATH/x.png" }] }, geometry: { bubble_me_1: squareGeometry } },
        { images: { bubble_me_1: [{ n: "b2", storagePath: "system-templates/SECRET-PATH-2/y.png" }] }, geometry: { bubble_me_1: squareGeometry } },
      ),
    ],
  };
}

describe("auditSystemTemplates", () => {
  const input = dump();
  const summary = auditSystemTemplates(input);

  it("bundle·variant 수와 짝 현황, status를 센다", () => {
    expect(summary.bundleCount).toBe(4);
    expect(summary.variantCount).toBe(7);
    expect(summary.pairing).toEqual({ both: 3, "android-only": 1, "ios-only": 0, none: 0 });
    expect(summary.byStatus).toEqual({ "published/public": 3, "draft/private": 1 });
  });

  it("role별 분류 건수와 충돌 있는 bundle(검토 C 대상)을 센다", () => {
    expect(summary.roleTable.main_title_color).toEqual({ same: 1, differs: 1 });
    expect(summary.roleTable.main_header_color).toEqual({ platformOnly: 1 }); // 시작 선택은 집계에서 뺀다
    expect(summary.roleTable.bubble_me_1).toEqual({ "kind-mismatch": 1 });
    expect(summary.totals.bundlesWithReview).toBe(1);
    expect(summary.review.map((entry) => entry.bundleId)).toEqual(["b-diff", "b-bubble"]);
    expect(summary.review[0]!.reviewRoles).toEqual([
      { role: "chat_background", class: "differs" },
      { role: "main_background", class: "unresolved-size" },
      { role: "main_title_color", class: "differs" },
    ]);
    expect(summary.review[1]!.reviewRoles).toEqual([]);
    expect(summary.review[1]!.kindMismatchRoles).toEqual(["bubble_me_1"]);
  });

  it("differs·unresolved-size·크기 판정 불가·큰 쪽 정본 가능 건수를 센다", () => {
    expect(summary.totals.byClass.differs).toBe(2);
    expect(summary.totals.byClass["unresolved-size"]).toBe(1);
    expect(summary.totals.unresolvedSizeImages).toBe(1);
    expect(summary.totals.largerWinsImages).toBe(1);
    expect(summary.totals.differsImages).toBe(1);
    expect(summary.totals.sizeUnknownImages).toBe(1); // main_background: Android 쪽 크기를 모른다.
  });

  it("라운드트립은 전부 통과하고 편집기 합침 시뮬레이션이 bundle마다 두 번 돈다", () => {
    expect(summary.roundTrip).toEqual({ checked: 7, failedBundles: [], identityFailedBundles: [] });
    expect(summary.mergeSimulation.runs).toBe(6);
    expect(summary.mergeSimulation.needsResize).toBe(2);
  });

  it("리포트는 제목·ID·role·건수만 담고 이미지 경로·catalog 좌표·색 값·URL은 담지 않는다", () => {
    const report = formatAuditReport(summary, { source: "덤프 파일: dump.json", generatedAt: "2026-12-01T00:00:00Z" });
    expect(report).toContain("다른 템플릿");
    expect(report).toContain("`b-diff`");
    expect(report).toContain("main_background(unresolved-size)");
    expect(report).toContain("이미지 크기 판정 불가");
    for (const secret of ["SECRET-ASSET-A", "SECRET-ASSET-B", "SECRET-PATH", "#FFAAAAAA", "#FFBBBBBB", "http", "system-templates/", "signed"]) {
      expect(report).not.toContain(secret);
    }
  });

  it("입력을 바꾸지 않고(얼린 입력) 같은 입력에는 같은 리포트를 낸다", () => {
    const frozen = deepFreeze(dump());
    const before = JSON.stringify(frozen);
    const first = formatAuditReport(auditSystemTemplates(frozen));
    expect(JSON.stringify(frozen)).toBe(before);
    expect(formatAuditReport(auditSystemTemplates(dump()))).toBe(first);
  });

  it("bundle 행이 없는 variant와 같은 원문 entry.id를 가진 두 variant를 센다", () => {
    const rows = dump();
    const dupIdBundle = [
      makeRow("android", { bundleId: "b-orphan", id: "o-a", images: { main_background: [{ n: "same-n" }] } }),
      makeRow("ios", { bundleId: "b-orphan", id: "o-i", raw: { upload_refs: (makeRow("android", { images: { main_background: [{ n: "same-n" }] } }).upload_refs) } }),
    ];
    const result = auditSystemTemplates({ bundles: rows.bundles, variants: [...rows.variants, ...dupIdBundle] });
    expect(result.orphanVariantCount).toBe(2);
    expect(result.bundleCount).toBe(5);
    expect(result.idCollision.duplicateRawEntryIds).toBeGreaterThanOrEqual(1);
  });

  it("빈 입력도 리포트를 만든다", () => {
    const empty = auditSystemTemplates({ bundles: [], variants: [] });
    expect(empty.bundleCount).toBe(0);
    expect(formatAuditReport(empty)).toContain("bundle 0개");
  });

  it("등록되지 않은 슬롯의 부가 값은 geometry 유무와 함께 폐기 집계한다", () => {
    const row = makeRow("android", { bundleId: "discard", raw: { bubble_edits: { markers: { unknown_bubble: { top: { start: 1, end: 3 } } } } } });
    const result = auditSystemTemplates({ bundles: [bundle("discard", "discard")], variants: [row] });
    expect(result.roundTrip.failedBundles).toEqual([]);
    expect(result.roundTrip.identityFailedBundles).toEqual([]);
    expect(result.carried.unmapped).toBe(1);
    expect(result.carried.bubbleWithoutGeometry).toBe(1);
    expect(formatAuditReport(result)).toContain("정본에서 폐기하는 값");
  });
});
