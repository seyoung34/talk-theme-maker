export {
  androidMarkersToBubbleGeometry,
  normalizeBubbleGeometry,
  parseBubbleGeometry,
} from "@/lib/theme/bubbleGeometry";
export {
  createAdminAssetPersistencePayload,
  bubbleAdjustmentToSpec,
  inferAdminAssetKind,
} from "@/lib/theme/adminAssetDomain";
export { validateTemplateName } from "@/lib/theme/templateName";
export { getThemeSlots } from "@/lib/theme/templates";
export { colorCandidateSelections } from "./colorSelections";
export { isCanonicalRole, isBubbleRole } from "@/lib/theme/role/registry";
export { isRoleDraftFresh, computeVariantSig } from "@/lib/theme/role/systemStore/signature";
export { mergeSystemVariantViews, systemVariantToThemeDraft } from "@/lib/theme/role/systemVariantMerge";
