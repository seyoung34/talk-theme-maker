import { classifyBundleVariants, type SystemBundleRow, type SystemVariantRow } from "@/lib/theme/role/systemStore/classify";

/** Build a detached, JSON-safe representation; diagnostics stay outside storage. */
export function buildSystemRoleDraft(bundle: SystemBundleRow, variants: readonly SystemVariantRow[]) {
  if (!variants.length || variants.some((row) => row.bundle_id !== bundle.id)) {
    throw new Error("System role draft requires variants from the given bundle");
  }
  const result = classifyBundleVariants({ bundle, variants });
  if (result.issues.length || Object.values(result.roundTrip).some((check) => !check.ok)) {
    throw new Error("System role draft cannot be built from invalid variants");
  }
  const draft = JSON.parse(JSON.stringify({
    schema: 1 as const,
    base: result.base,
    overrides: result.overrides,
    ids: result.ids,
    conflicts: result.entries.filter((entry) => ["differs", "kind-mismatch", "unresolved-size", "sameAsset"].includes(entry.class)),
  })) as { schema: 1; base: typeof result.base; overrides: typeof result.overrides; ids: typeof result.ids; conflicts: typeof result.entries };
  const discarded = Object.fromEntries(Object.entries(result.carried).map(([platform, carried]) => [platform,
    carried.unmapped.length + Object.values(carried.derivedBubbleLegacy).reduce((sum, map) => sum + Object.keys(map).length, 0),
  ]));
  return { draft, discarded };
}
