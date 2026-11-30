import {
  classifyBundleVariants,
  collectEntryIdentities,
  entryClassSeverity,
  type BundleClassification,
  type ClassBucket,
  type EntryClass,
  type SystemBundleRow,
  type SystemVariantRow,
} from "@/lib/theme/role/systemStore/classify";
import type { RemoteSlotUploads } from "@/lib/theme/systemTemplates/types";

/**
 * 서버 시스템 템플릿 감사 집계와 사람이 읽는 리포트 (S10-0). 읽기 전용 순수 함수다.
 *
 * 입력은 `system_template_bundles`/`system_template_variants` 행(또는 같은 모양의 덤프)이고, 출력에는
 * 이미지 바이트·서명 URL·사용자 정보·값 본문이 없다. bundle은 제목·ID·상태만, role은 이름과 분류만 나온다.
 */

export type AuditInput = { bundles: readonly SystemBundleRow[]; variants: readonly SystemVariantRow[] };

export type RoleClassCounts = Partial<Record<EntryClass, number>>;

export type ReviewBundle = {
  bundleId: string;
  title?: string;
  status?: string;
  visibility?: string;
  pairing: BundleClassification["pairing"];
  /** 두 variant 값이 달라 사람이 정해야 하는 role(`differs`·`unresolved-size`). 검토 C 대상. */
  reviewRoles: { role: string; class: EntryClass }[];
  /** 종류가 달라(9-patch ↔ 일반 이미지) 항상 플랫폼별로 남는 role. */
  kindMismatchRoles: string[];
};

export type JsonSizeStats = { count: number; p50: number; p95: number; max: number };

export type AuditSummary = {
  bundleCount: number;
  variantCount: number;
  /** bundle 행이 없는 variant 수. */
  orphanVariantCount: number;
  pairing: Record<BundleClassification["pairing"], number>;
  byStatus: Record<string, number>;
  /** role(저장 키) → 분류별 bundle 수. 같은 role도 bundle마다 한 번 센다(가장 심각한 분류). */
  roleTable: Record<string, RoleClassCounts>;
  /** entry(role×버킷) 분류별 건수. */
  bucketTable: Partial<Record<ClassBucket, RoleClassCounts>>;
  totals: {
    /** 분류 합계(role × bundle). */
    byClass: RoleClassCounts;
    bundlesWithReview: number;
    differsImages: number;
    /** 이미지가 달라도 PR #82 규칙(정사각·크기 다름)으로 큰 쪽을 정본으로 정할 수 있는 건수. */
    largerWinsImages: number;
    unresolvedSizeImages: number;
    /** 같은 role 양쪽에 다른 이미지가 있는데 한쪽이라도 크기를 모르는 건수(= `catalogMetadata` 없음). */
    sizeUnknownImages: number;
    sameAssetImages: number;
  };
  roundTrip: { checked: number; failedBundles: string[]; identityFailedBundles: string[] };
  carried: { derivedBubbleLegacy: number; unmapped: number; variantsWithUnmapped: number; bubbleWithoutGeometry: number };
  legacyNormalizedVariants: number;
  selectionsNormalizedVariants: number;
  mergeSimulation: {
    runs: number;
    conflictsByReason: Record<string, number>;
    needsResize: number;
    shadowedColors: number;
  };
  idCollision: {
    /** role 키로 올린 뒤 같은 업로드 id인데 내용이 다른 (bundle, role) 수. */
    bundleRoles: number;
    /** 서로 다른 variant에 같은 원문 `entry.id`가 있는 id 수. */
    duplicateRawEntryIds: number;
  };
  jsonSize: JsonSizeStats;
  issues: Record<string, number>;
  review: ReviewBundle[];
  bundles: BundleClassification[];
};

const reviewClasses: readonly EntryClass[] = ["differs", "unresolved-size"];

function percentile(sorted: number[], fraction: number) {
  if (sorted.length === 0) return 0;
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * fraction) - 1))]!;
}

const encoder = new TextEncoder();
function jsonBytes(row: SystemVariantRow) {
  return encoder.encode(JSON.stringify([row.colors ?? null, row.candidate_selections ?? null, row.bubble_edits ?? null, row.upload_refs ?? null])).length;
}

function bump<T extends string>(counts: Partial<Record<T, number>>, key: T) {
  counts[key] = (counts[key] ?? 0) + 1;
}

/** 이슈 코드에서 대상 ID를 떼어 낸 종류. */
const issueKind = (issue: string) => issue.split(":")[0]!;

export function auditSystemTemplates(input: AuditInput): AuditSummary {
  const variantsByBundle = new Map<string, SystemVariantRow[]>();
  for (const row of input.variants) {
    const list = variantsByBundle.get(row.bundle_id) ?? [];
    list.push(row);
    variantsByBundle.set(row.bundle_id, list);
  }
  const bundleIds = new Set(input.bundles.map((bundle) => bundle.id));
  const bundleRows: SystemBundleRow[] = [...input.bundles];
  let orphanVariantCount = 0;
  for (const [bundleId, rows] of variantsByBundle) {
    if (bundleIds.has(bundleId)) continue;
    orphanVariantCount += rows.length;
    bundleRows.push({ id: bundleId });
  }
  bundleRows.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

  const bundles = bundleRows.map((bundle) => classifyBundleVariants({ bundle, variants: variantsByBundle.get(bundle.id) ?? [] }));

  const summary: AuditSummary = {
    bundleCount: bundleRows.length,
    variantCount: input.variants.length,
    orphanVariantCount,
    pairing: { both: 0, "android-only": 0, "ios-only": 0, none: 0 },
    byStatus: {},
    roleTable: {},
    bucketTable: {},
    totals: { byClass: {}, bundlesWithReview: 0, differsImages: 0, largerWinsImages: 0, unresolvedSizeImages: 0, sizeUnknownImages: 0, sameAssetImages: 0 },
    roundTrip: { checked: 0, failedBundles: [], identityFailedBundles: [] },
    carried: { derivedBubbleLegacy: 0, unmapped: 0, variantsWithUnmapped: 0, bubbleWithoutGeometry: 0 },
    legacyNormalizedVariants: 0,
    selectionsNormalizedVariants: 0,
    mergeSimulation: { runs: 0, conflictsByReason: {}, needsResize: 0, shadowedColors: 0 },
    idCollision: { bundleRoles: 0, duplicateRawEntryIds: 0 },
    jsonSize: { count: 0, p50: 0, p95: 0, max: 0 },
    issues: {},
    review: [],
    bundles,
  };

  for (const bundle of bundles) {
    summary.pairing[bundle.pairing] += 1;
    const statusKey = `${bundle.status ?? "?"}/${bundle.visibility ?? "?"}`;
    summary.byStatus[statusKey] = (summary.byStatus[statusKey] ?? 0) + 1;

    for (const [role, entryClass] of Object.entries(bundle.roles)) {
      if (!entryClass) continue;
      const counts = (summary.roleTable[role] ??= {});
      bump(counts, entryClass);
      bump(summary.totals.byClass, entryClass);
    }
    for (const entry of bundle.entries) {
      if (entry.derived) continue;
      const counts = (summary.bucketTable[entry.bucket] ??= {});
      bump(counts, entry.class);
      if (entry.bucket !== "remoteUploadRefs") continue;
      if (entry.class === "sameAsset") summary.totals.sameAssetImages += 1;
      if (entry.class === "differs") {
        summary.totals.differsImages += 1;
        if (entry.detail === "larger-wins") summary.totals.largerWinsImages += 1;
      }
      if (entry.class === "unresolved-size") summary.totals.unresolvedSizeImages += 1;
    }
    summary.totals.sizeUnknownImages += bundle.sizeUnknownRoles.length;
    summary.idCollision.bundleRoles += bundle.idCollisionRoles.length;

    for (const result of Object.values(bundle.roundTrip)) {
      summary.roundTrip.checked += 1;
      if (!result.ok && !summary.roundTrip.failedBundles.includes(bundle.bundleId)) summary.roundTrip.failedBundles.push(bundle.bundleId);
      if (!result.identityPreserved && !summary.roundTrip.identityFailedBundles.includes(bundle.bundleId)) summary.roundTrip.identityFailedBundles.push(bundle.bundleId);
    }
    for (const [platform, carried] of Object.entries(bundle.carried)) {
      const derived = Object.values(carried.derivedBubbleLegacy).reduce((sum, map) => sum + Object.keys(map).length, 0);
      summary.carried.derivedBubbleLegacy += derived;
      summary.carried.unmapped += carried.unmapped.length;
      const row = (variantsByBundle.get(bundle.bundleId) ?? []).find((variant) => variant.platform === platform);
      const edits = row?.bubble_edits as { geometry?: Record<string, unknown> } | null | undefined;
      summary.carried.bubbleWithoutGeometry += carried.unmapped.filter((entry) => ["bubbleMarkers", "bubbleInsets", "bubbleStretch"].includes(entry.bucket) && !edits?.geometry?.[entry.slotId]).length;
      if (carried.unmapped.length) summary.carried.variantsWithUnmapped += 1;
    }
    summary.legacyNormalizedVariants += bundle.legacyNormalized.length;
    summary.selectionsNormalizedVariants += bundle.selectionsNormalized.length;
    for (const run of bundle.mergeSimulation) {
      summary.mergeSimulation.runs += 1;
      summary.mergeSimulation.needsResize += run.needsResize;
      summary.mergeSimulation.shadowedColors += run.shadowedColors;
      for (const conflict of run.conflicts) bump(summary.mergeSimulation.conflictsByReason, conflict.reason);
    }
    for (const issue of bundle.issues) bump(summary.issues, issueKind(issue));

    const reviewRoles = Object.entries(bundle.roles)
      .filter((entry): entry is [string, EntryClass] => entry[1] !== undefined && reviewClasses.includes(entry[1]))
      .map(([role, entryClass]) => ({ role, class: entryClass }))
      .sort((a, b) => (a.role < b.role ? -1 : a.role > b.role ? 1 : 0));
    const kindMismatchRoles = Object.entries(bundle.roles)
      .filter(([, entryClass]) => entryClass === "kind-mismatch")
      .map(([role]) => role)
      .sort();
    if (reviewRoles.length > 0) summary.totals.bundlesWithReview += 1;
    if (reviewRoles.length > 0 || kindMismatchRoles.length > 0) {
      summary.review.push({
        bundleId: bundle.bundleId,
        ...(bundle.title ? { title: bundle.title } : {}),
        ...(bundle.status ? { status: bundle.status } : {}),
        ...(bundle.visibility ? { visibility: bundle.visibility } : {}),
        pairing: bundle.pairing,
        reviewRoles,
        kindMismatchRoles,
      });
    }
  }
  summary.review.sort((a, b) => b.reviewRoles.length - a.reviewRoles.length || (a.bundleId < b.bundleId ? -1 : 1));

  const idToVariants = new Map<string, Set<string>>();
  for (const row of input.variants) {
    const refs = row.upload_refs;
    if (typeof refs !== "object" || refs === null || Array.isArray(refs)) continue;
    for (const entry of collectEntryIdentities(refs as RemoteSlotUploads)) {
      const [, field, ...value] = entry.split("|");
      if (field !== "id") continue;
      const id = value.join("|");
      const owners = idToVariants.get(id) ?? new Set<string>();
      owners.add(row.id);
      idToVariants.set(id, owners);
    }
  }
  summary.idCollision.duplicateRawEntryIds = [...idToVariants.values()].filter((owners) => owners.size > 1).length;

  const sizes = input.variants.map(jsonBytes).sort((a, b) => a - b);
  summary.jsonSize = { count: sizes.length, p50: percentile(sizes, 0.5), p95: percentile(sizes, 0.95), max: sizes[sizes.length - 1] ?? 0 };
  return summary;
}

// ---------------------------------------------------------------------------------------------------------------------
// 리포트
// ---------------------------------------------------------------------------------------------------------------------

const classOrder: readonly EntryClass[] = ["same", "sameAsset", "onlyOne", "platformOnly", "differs", "kind-mismatch", "unresolved-size"];

const cell = (value: number | undefined) => String(value ?? 0);

function safeText(value: string | undefined, max = 60) {
  const collapsed = (value ?? "").replace(/[\r\n|`]+/g, " ").trim();
  return collapsed.length > max ? `${collapsed.slice(0, max - 1)}…` : collapsed;
}

function table(header: string[], rows: string[][]) {
  return [`| ${header.join(" | ")} |`, `| ${header.map(() => "---").join(" | ")} |`, ...rows.map((row) => `| ${row.join(" | ")} |`)].join("\n");
}

const sortedEntries = <T,>(record: Record<string, T>) => Object.entries(record).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));

/**
 * 사람이 읽는 리포트(마크다운). 값 본문은 없다: bundle은 제목·ID·상태, role은 이름·분류만 나온다.
 * `meta.source`는 입력 출처 라벨(예: "덤프 파일: dump.json")이고 접속 정보를 넣지 않는다.
 */
export function formatAuditReport(summary: AuditSummary, meta: { source?: string; generatedAt?: string } = {}): string {
  const lines: string[] = [];
  lines.push("# 서버 시스템 템플릿 role 감사 리포트 (읽기 전용)");
  lines.push("");
  if (meta.generatedAt) lines.push(`- 생성 시각: ${meta.generatedAt}`);
  if (meta.source) lines.push(`- 입력: ${meta.source}`);
  lines.push("- 성격: 분류만 한다. DB·Storage·정본을 쓰거나 바꾸지 않았고, 이미지 바이트·서명 URL·사용자 정보·값 본문은 이 리포트에 없다.");
  lines.push("");

  lines.push("## 1. 규모");
  lines.push("");
  lines.push(`- bundle ${summary.bundleCount}개, variant ${summary.variantCount}행${summary.orphanVariantCount ? ` (bundle 행이 없는 variant ${summary.orphanVariantCount}행 포함)` : ""}`);
  lines.push(`- variant 짝: 양쪽 ${summary.pairing.both} / Android만 ${summary.pairing["android-only"]} / iOS만 ${summary.pairing["ios-only"]} / variant 없음 ${summary.pairing.none}`);
  lines.push(`- status/visibility: ${sortedEntries(summary.byStatus).map(([key, count]) => `${key} ${count}`).join(", ") || "-"}`);
  lines.push(`- variant jsonb(colors·candidate_selections·bubble_edits·upload_refs) 바이트: p50 ${summary.jsonSize.p50}, p95 ${summary.jsonSize.p95}, max ${summary.jsonSize.max}`);
  lines.push("");

  lines.push("## 2. 판정 요약");
  lines.push("");
  lines.push(`- 두 variant 값이 달라 사람이 정해야 하는 bundle(검토 C 대상): ${summary.totals.bundlesWithReview}개`);
  lines.push(`- role×bundle 분류 합계: ${classOrder.map((entryClass) => `${entryClass} ${cell(summary.totals.byClass[entryClass])}`).join(", ")}`);
  lines.push(`- differs·unresolved-size 건수: differs ${cell(summary.totals.byClass.differs)}, unresolved-size ${cell(summary.totals.byClass["unresolved-size"])}`);
  lines.push(
    `- 이미지(원격 ref) 쌍: 같은 에셋 ${summary.totals.sameAssetImages}, 다른 이미지 ${summary.totals.differsImages}(그중 정사각·크기 다름으로 큰 쪽 정본 가능 ${summary.totals.largerWinsImages}), 크기 규칙으로 못 정함 ${summary.totals.unresolvedSizeImages}`,
  );
  lines.push(`- **이미지 크기 판정 불가**(다른 이미지인데 한쪽이라도 \`catalogMetadata\` 크기를 모름): ${summary.totals.sizeUnknownImages}건`);
  lines.push("");

  lines.push("## 3. role별 분류 건수 (bundle 수)");
  lines.push("");
  lines.push("같은 role도 bundle마다 한 번 세고, 한 role 안에서는 가장 심각한 분류를 쓴다. 시작 선택(`<role>:base`·자동 색상)과, 이미지가 달라 따라 달라진 후보 선택 id는 이미지 분류에 맡기고 집계에서 뺀다.");
  lines.push("");
  const roleRows = sortedEntries(summary.roleTable).map(([role, counts]) => [`\`${role}\``, ...classOrder.map((entryClass) => cell(counts[entryClass]))]);
  lines.push(roleRows.length ? table(["role", ...classOrder], roleRows) : "(값이 있는 role 없음)");
  lines.push("");

  lines.push("## 4. 버킷별 분류 건수 (entry = role × 버킷)");
  lines.push("");
  lines.push("시작 선택(`<role>:base`·자동 색상)과 이미지를 따라 달라진 후보 선택은 뺀 건수다.");
  lines.push("");
  const bucketRows = (Object.entries(summary.bucketTable) as [ClassBucket, RoleClassCounts][])
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([bucket, counts]) => [bucket, ...classOrder.map((entryClass) => cell(counts[entryClass]))]);
  lines.push(bucketRows.length ? table(["bucket", ...classOrder], bucketRows) : "(없음)");
  lines.push("");

  lines.push("## 5. 라운드트립·ID 보존");
  lines.push("");
  lines.push(`- 검사한 variant ${summary.roundTrip.checked}행: 시스템 정본 전용 투영 실패 bundle ${summary.roundTrip.failedBundles.length}개${summary.roundTrip.failedBundles.length ? ` (${summary.roundTrip.failedBundles.join(", ")})` : ""}`);
  lines.push(`- \`entry.id\`·\`storagePath\`·\`catalog.assetId\` 비트 보존 실패 bundle ${summary.roundTrip.identityFailedBundles.length}개${summary.roundTrip.identityFailedBundles.length ? ` (${summary.roundTrip.identityFailedBundles.join(", ")})` : ""}`);
  lines.push(`- 정본에서 폐기하는 값: geometry와 함께 저장된 markers/insets/stretch ${summary.carried.derivedBubbleLegacy}건, role로 올릴 수 없는 슬롯 값 ${summary.carried.unmapped}건(variant ${summary.carried.variantsWithUnmapped}행). 이 중 geometry 없는 말풍선 부가 값 ${summary.carried.bubbleWithoutGeometry}건`);
  lines.push(`- 레거시 슬롯 키 정규화가 raw 행의 색을 바꾼 variant: ${summary.legacyNormalizedVariants}행, 편집기가 시작 선택(자동 색상·기본 후보)을 채워 후보 선택이 raw와 달라진 variant: ${summary.selectionsNormalizedVariants}행`);
  lines.push("");

  lines.push("## 6. 편집기 합침(PR #82) 시뮬레이션");
  lines.push("");
  lines.push(`- 양쪽 variant가 있는 bundle마다 두 플랫폼을 각각 활성으로 열어 본 ${summary.mergeSimulation.runs}회의 결과`);
  const reasons = sortedEntries(summary.mergeSimulation.conflictsByReason).map(([reason, count]) => `${reason} ${count}`);
  lines.push(`- 정본에 못 들어간 반대 값(\`roleMerge.conflicts\`): ${reasons.length ? reasons.join(", ") : "없음"}`);
  lines.push(`- \`needsResize\`(큰 쪽 정본): ${summary.mergeSimulation.needsResize}건, 색 \`shadow\`: ${summary.mergeSimulation.shadowedColors}건`);
  lines.push("");

  lines.push("## 7. ID 충돌 후보");
  lines.push("");
  lines.push(`- role 키로 올린 뒤 같은 업로드 id인데 내용이 다른 (bundle, role): ${summary.idCollision.bundleRoles}건`);
  lines.push(`- 서로 다른 variant에 같은 원문 \`entry.id\`가 있는 id: ${summary.idCollision.duplicateRawEntryIds}개`);
  lines.push("");

  lines.push("## 8. bundle마다 검토 필요 목록 (검토 C 대상)");
  lines.push("");
  const reviewList = summary.review.filter((bundle) => bundle.reviewRoles.length > 0);
  if (reviewList.length === 0) lines.push("(값이 다른 role이 있는 bundle 없음)");
  for (const bundle of reviewList) {
    lines.push(`- ${safeText(bundle.title) || "(제목 없음)"} (\`${bundle.bundleId}\`) — ${bundle.status ?? "?"}/${bundle.visibility ?? "?"}, 짝 ${bundle.pairing}`);
    lines.push(`  - 검토 role ${bundle.reviewRoles.length}개: ${bundle.reviewRoles.map((entry) => `${entry.role}(${entry.class})`).join(", ")}`);
    if (bundle.kindMismatchRoles.length) lines.push(`  - 종류 불일치(항상 플랫폼별): ${bundle.kindMismatchRoles.join(", ")}`);
  }
  const kindOnly = summary.review.filter((bundle) => bundle.reviewRoles.length === 0);
  if (kindOnly.length) {
    lines.push("");
    lines.push("값 충돌은 없고 종류 불일치(항상 플랫폼별)만 있는 bundle:");
    for (const bundle of kindOnly) lines.push(`- ${safeText(bundle.title) || "(제목 없음)"} (\`${bundle.bundleId}\`): ${bundle.kindMismatchRoles.join(", ")}`);
  }
  lines.push("");

  lines.push("## 9. 입력 이슈");
  lines.push("");
  const issues = sortedEntries(summary.issues);
  lines.push(issues.length ? issues.map(([kind, count]) => `- ${kind}: ${count}`).join("\n") : "없음");
  lines.push("");
  lines.push(`분류 규칙 요약: ${entryClassSeverity.join(" < ")} (오른쪽일수록 심각).`);
  return lines.join("\n");
}
