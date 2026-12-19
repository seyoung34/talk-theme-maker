import type { Dispatch, SetStateAction } from "react";
import type { MobileSheetSnap } from "./MobileEditSheet";

export function openAiBubbleEditor<T extends { role: string }>({ slots, preferredRole, selectSlot, clearPreview, setMode, setSnap }: {
  slots: readonly T[];
  preferredRole?: string;
  selectSlot: (slot: T) => void;
  clearPreview: () => void;
  setMode: (mode: "edit") => void;
  setSnap: Dispatch<SetStateAction<MobileSheetSnap>>;
}) {
  const slot =
    (preferredRole ? slots.find(s => s.role === preferredRole) : undefined) ??
    slots.find(slot => slot.role === "bubble_me_1") ??
    slots.find(slot => slot.role.startsWith("bubble_"));
  if (slot) selectSlot(slot);
  clearPreview();
  setMode("edit");
  setSnap(current => current === "collapsed" ? "half" : current);
}
