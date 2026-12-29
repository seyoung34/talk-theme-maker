"use client";

import { useCallback, useEffect, useRef, type Dispatch, type SetStateAction } from "react";
import type { ProjectNotice } from "@/components/project/editorTypes";
import { resolveEditorColors } from "@/components/project/autoColorRecommendations";
import { createThemeDraftSignature } from "@/components/project/draftSignature";
import { autoMainPaletteCandidateId } from "@/lib/theme/autoColor";
import { getDerivedColorRule } from "@/lib/theme/project/colorInheritance";
import { applyDraftCommand } from "@/lib/theme/project/draftCommands";
import { getResolvedColor } from "@/lib/theme/project/state";
import type { ThemeDraft } from "@/lib/theme/project/draft";
import { projectDraftToPlatform, type RoleDraft } from "@/lib/theme/role/projection";
import { isCanonicalRole, type CanonicalRole } from "@/lib/theme/role/registry";
import type { ThemeAssetSlot, ThemeTemplate, ThemeTemplateId } from "@/lib/theme/templates";
import type { ThemePlatform } from "@/lib/theme/types";
import type { RunWithUndo } from "@/components/project/hooks/useDraftUndo";

type Options = { platform: ThemePlatform; templateId: ThemeTemplateId; template: ThemeTemplate; slots: ThemeAssetSlot[]; draft: ThemeDraft; getDraft: () => ThemeDraft; replaceDraft: (draft: ThemeDraft) => void; runWithUndo: RunWithUndo; setNotice: Dispatch<SetStateAction<ProjectNotice | null>>; scope: string };

/** A notice belongs to one applied revision, and never restores over a later edit. */
export function useRevisionColorNotice({ platform, templateId, template, slots, draft, getDraft, replaceDraft, runWithUndo, setNotice, scope }: Options) {
  const generation = useRef(0);
  const activeNotice = useRef<{ notice: ProjectNotice; signature: string } | null>(null);
  useEffect(() => {
    generation.current += 1;
    const active = activeNotice.current;
    activeNotice.current = null;
    if (active) setNotice(current => current === active.notice ? null : current);
    return () => { generation.current += 1; };
  }, [scope, platform, templateId, setNotice]);
  useEffect(() => {
    const active = activeNotice.current;
    if (!active || createThemeDraftSignature(draft) === active.signature) return;
    activeNotice.current = null;
    generation.current += 1;
    setNotice(current => current === active.notice ? null : current);
  }, [draft, setNotice]);
  return useCallback((before: RoleDraft, after: RoleDraft, appliedRoles: readonly CanonicalRole[]) => {
    const ticket = ++generation.current;
    const oldView = projectDraftToPlatform(before, platform).draft;
    const newView = projectDraftToPlatform(after, platform).draft;
    const expected = createThemeDraftSignature(newView);
    const resolve = (draft: ThemeDraft) => resolveEditorColors({ platform, templateId, uploads: draft.uploads, colors: draft.colors, candidateSelections: draft.candidateSelections, setBy: draft.setBy, themeMode: draft.themeMode, colorSeeds: draft.colorSeeds, bubbleEdits: { geometry: draft.bubbleGeometry, markers: draft.bubbleMarkers, insets: draft.bubbleInsets, stretch: draft.bubbleStretch }, isFreshResult: true });
    void Promise.all([resolve(oldView), resolve(newView)]).then(([oldColors, newColors]) => {
      if (ticket !== generation.current || createThemeDraftSignature(getDraft()) !== expected) return;
      const automatic = (draft: ThemeDraft, slot: ThemeAssetSlot) => isCanonicalRole(slot.role) && (draft.candidateSelections[slot.id] === autoMainPaletteCandidateId || (draft.setBy?.[slot.role] !== "operator" && draft.colors[slot.id] === undefined && Boolean(getDerivedColorRule(slot.role))));
      const changes = slots.flatMap(slot => {
        if (slot.kind !== "color" || appliedRoles.includes(slot.role as CanonicalRole) || !automatic(oldView, slot) || !automatic(newView, slot)) return [];
        const previous = getResolvedColor(slot, oldColors.colors, oldColors.candidateSelections, templateId, template, slots);
        const next = getResolvedColor(slot, newColors.colors, newColors.candidateSelections, templateId, template, slots);
        return previous && next && previous.toUpperCase() !== next.toUpperCase() ? [{ slotId: slot.id, previous }] : [];
      });
      if (!changes.length) return;
      const notice: ProjectNotice = {
        tone: "info", message: "어울리는 주변 색도 함께 맞췄어요.", persistent: true, dismissLabel: "확인",
        action: { label: "선택한 곳만 변경", onAct: () => {
          generation.current += 1;
          activeNotice.current = null;
          if (createThemeDraftSignature(getDraft()) !== expected) return;
          runWithUndo("주변 색을 이전 값으로 고정했어요", () => {
            let current = getDraft();
            const ctx = { slots, templateId, template, platform, now: Date.now() };
            for (const change of changes) current = applyDraftCommand(current, { type: "set-color", slotId: change.slotId, value: change.previous }, ctx).draft;
            replaceDraft(current);
          });
        } },
      };
      setNotice(current => {
        if (current?.persistent && current.message !== notice.message) return current;
        activeNotice.current = { notice, signature: expected };
        return notice;
      });
    }).catch(error => console.warn("Could not compare revised colors.", error));
  }, [getDraft, platform, replaceDraft, runWithUndo, setNotice, slots, template, templateId]);
}
