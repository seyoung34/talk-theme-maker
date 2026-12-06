import type { ArchetypeId } from "./types";

/**
 * Archetypes that need no separate parts (paws, tail, feet). Generated characters never get the hand drawn
 * sample parts, so real-mode jobs use only these.
 */
export const realModeArchetypes: readonly ArchetypeId[] = ["corner-companion", "below-speaker"];

export type ArchetypeRestriction = { archetype: ArchetypeId; note?: string };

export function restrictArchetypeForGenerated(id: ArchetypeId): ArchetypeRestriction {
  if (realModeArchetypes.includes(id)) return { archetype: id };
  return {
    archetype: "corner-companion",
    note: `archetype ${id} needs separate parts that are not generated yet; fell back to corner-companion`,
  };
}

/** Demo jobs (fake image provider) may use sample parts; real and unknown-mode jobs may not. */
export function isGeneratedJob(qualityMode: string | undefined): boolean {
  return qualityMode !== "demo";
}
