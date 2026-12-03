export const MAX_REFERENCES = 4;
export const MAX_REFERENCE_BYTES = 10 * 1024 * 1024;
export const REFERENCE_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;
export const REFERENCE_ACCEPT = REFERENCE_TYPES.join(",");
