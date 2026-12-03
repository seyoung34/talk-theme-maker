import type { SlotCandidateSelections, SlotColors } from "./state";

type SnapshotEntry = { color?: string; selection?: string };
export type AutoColorSnapshot = Record<string, SnapshotEntry>;

export function captureAutoColorSnapshot(slotIds: string[], colors: SlotColors, selections: SlotCandidateSelections): AutoColorSnapshot {
  return Object.fromEntries(slotIds.map((id) => [id, { color: colors[id], selection: selections[id] }]));
}

export function restoreAutoColorSnapshot(snapshot: AutoColorSnapshot, colors: SlotColors, selections: SlotCandidateSelections) {
  const restoredColors = { ...colors };
  const restoredSelections = { ...selections };
  for (const [id, entry] of Object.entries(snapshot)) {
    if (entry.color === undefined) delete restoredColors[id]; else restoredColors[id] = entry.color;
    if (entry.selection === undefined) delete restoredSelections[id]; else restoredSelections[id] = entry.selection;
  }
  return { colors: restoredColors, selections: restoredSelections };
}
