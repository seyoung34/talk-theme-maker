import {
  MAX_REFERENCES,
  MAX_REFERENCE_BYTES,
  REFERENCE_TYPES,
} from "@/lib/theme/engineResult/referenceLimits";

export type AttachedReference = {
  id: string;
  file: File;
  previewUrl: string;
};

export function isAllowedReferenceType(type: string): boolean {
  return (REFERENCE_TYPES as readonly string[]).includes(type);
}

export function validateIncomingReferenceFiles(
  incoming: File[],
  currentCount: number,
): { accepted: AttachedReference[]; error: string | null } {
  if (incoming.length === 0) {
    return { accepted: [], error: null };
  }

  let remainingSlots = MAX_REFERENCES - currentCount;
  if (remainingSlots <= 0) {
    return {
      accepted: [],
      error: `참고 사진은 최대 ${MAX_REFERENCES}장까지 첨부할 수 있어요.`,
    };
  }

  const accepted: AttachedReference[] = [];
  let rejectedReason: string | null = null;

  for (const file of incoming) {
    if (!isAllowedReferenceType(file.type)) {
      rejectedReason = "PNG, JPEG, WebP 이미지만 첨부할 수 있어요.";
      continue;
    }
    if (file.size > MAX_REFERENCE_BYTES) {
      rejectedReason = "참고 사진은 장당 10MB 이하만 첨부할 수 있어요.";
      continue;
    }
    if (remainingSlots <= 0) {
      rejectedReason = `참고 사진은 최대 ${MAX_REFERENCES}장까지 첨부할 수 있어요.`;
      break;
    }
    remainingSlots -= 1;
    accepted.push({
      id: `${file.name}-${file.size}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      file,
      previewUrl: URL.createObjectURL(file),
    });
  }

  return { accepted, error: rejectedReason };
}

export function revokeReferenceUrls(items: readonly AttachedReference[]): void {
  for (const item of items) {
    URL.revokeObjectURL(item.previewUrl);
  }
}
