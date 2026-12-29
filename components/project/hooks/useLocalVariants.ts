"use client";

import { useCallback, useRef } from "react";
import type { EditorHistory } from "@/components/project/hooks/useEditorHistory";
import { applyBodyStyleToDesignSpec, bubbleBodyRoles, resolveBodyStyle, type BubbleBodyRole, type BubbleBodyStyleMap } from "@/lib/theme/engineResult/compose/bodyStyle";
import { canRecolorBubbles, recolorBubbles } from "@/lib/theme/engineResult/compose/dom/recolorBubbles";
import { buildLocalVariants, parseLocalIntent, type LocalVariant, type LocalVariantInput } from "@/lib/theme/localVariants";
import type { ThemeDraft } from "@/lib/theme/project/draft";
import type { DraftCommand, DraftCommandContext, DraftCommandResult } from "@/lib/theme/project/draftCommands";
import { getResolvedColor } from "@/lib/theme/project/state";
import { resolveRoleAlias } from "@/lib/theme/role/aliases";
import { projectDraftToPlatform, type RoleDraft } from "@/lib/theme/role/projection";
import { isCanonicalRole } from "@/lib/theme/role/registry";

export type LocalVariantsControl = {
  /** 로컬에서 처리할 요청이 아니면 `null`. 처리할 수 있는 요청인데 바꿀 곳이 없으면 `variants`가 `null`이다. */
  propose: (text: string) => { variants: [LocalVariant, LocalVariant] | null } | null;
  apply: (variant: LocalVariant) => Promise<boolean>;
};

type Options = {
  getDraft: () => ThemeDraft;
  getRoleDraft: () => RoleDraft | undefined;
  seedRoleDraft: (next: RoleDraft | undefined) => void;
  replaceDraft: (next: ThemeDraft) => void;
  runCommand: (command: DraftCommand, ctx: DraftCommandContext) => DraftCommandResult;
  commandContext: () => DraftCommandContext;
  history: Pick<EditorHistory, "record">;
  isBlocked: () => boolean;
  /** 배경 이미지가 덮는 표면의 실제 색. */
  imageSurfaces: () => LocalVariantInput["imageSurfaces"];
};

const isPinned = (draft: ThemeDraft, role: string) => isCanonicalRole(role) && draft.setBy?.[resolveRoleAlias(role).canonical] === "operator";

/** AI 패널의 무료 로컬 A/B. 생성 API를 부르지 않는다. */
export function useLocalVariants(options: Options): LocalVariantsControl {
  const latest = useRef(options);
  latest.current = options;

  const propose = useCallback<LocalVariantsControl["propose"]>((text) => {
    const intent = parseLocalIntent(text);
    if (!intent) return null;
    const { getDraft, getRoleDraft, commandContext, imageSurfaces } = latest.current;
    const draft = getDraft();
    const roleDraft = getRoleDraft();
    const { slots, templateId, template } = commandContext();
    const colorSlots = slots.filter((slot) => slot.kind === "color");
    // 사용자가 올린 말풍선이 있는 쪽은 글자색을 함께 쓰므로 그 쪽 전체를 건드리지 않는다.
    const sides = (["me", "you"] as const).filter((side) => !bubbleBodyRoles.some((role) => role.startsWith(`bubble_${side}_`) && isPinned(draft, role)));
    const bubbles = bubbleBodyRoles.flatMap((role) => {
      const spec = roleDraft?.bubble.designs[role];
      if (!spec || !sides.some((side) => role.startsWith(`bubble_${side}_`)) || !canRecolorBubbles(roleDraft, [role])) return [];
      const { fill, borderColor, borderWidth, preset, radius } = applyBodyStyleToDesignSpec(spec, resolveBodyStyle(roleDraft.bubble.bodyStyle, role)).design;
      return [{ role, fill, borderColor, borderWidth, preset, radius }];
    });
    const variants = buildLocalVariants({
      slots: colorSlots.map((slot) => ({ id: slot.id, role: slot.role, value: getResolvedColor(slot, draft.colors, draft.candidateSelections, templateId, template, slots) })),
      pinned: new Set(colorSlots.filter((slot) => isPinned(draft, slot.role)).map((slot) => slot.role)),
      imageSurfaces: imageSurfaces(),
      themeMode: draft.themeMode,
      colorSeeds: draft.colorSeeds,
      bubbles,
    }, intent);
    return { variants };
  }, []);

  const apply = useCallback<LocalVariantsControl["apply"]>(async (variant) => {
    const { getDraft, getRoleDraft, isBlocked } = latest.current;
    if (isBlocked()) return false;
    const view = getDraft();
    let restyled: RoleDraft | undefined;
    const current = getRoleDraft();
    if (variant.bubbles && current) {
      const roles = variant.bubbles.roles.filter((role) => !isPinned(view, role));
      const designs = { ...current.bubble.designs };
      const style: BubbleBodyStyleMap = { ...current.bubble.bodyStyle };
      for (const role of roles as BubbleBodyRole[]) {
        const spec = designs[role];
        const shape = variant.bubbles.shape[role];
        if (spec && shape) designs[role] = { ...spec, design: { ...spec.design, ...shape }, updatedAt: Date.now() };
        if (variant.bubbles.style[role]) style[role] = { ...style[role], ...variant.bubbles.style[role] };
      }
      if (roles.length) restyled = await recolorBubbles({ ...current, bubble: { ...current.bubble, designs } }, Object.keys(style).length ? style : undefined, roles);
      // 그리는 동안 다른 편집이 있었으면 그 편집을 덮지 않는다.
      if (getDraft() !== view || latest.current.isBlocked()) return false;
    }
    const { history, seedRoleDraft, replaceDraft, runCommand, commandContext } = latest.current;
    history.record(() => {
      const ctx = commandContext();
      if (restyled) {
        const next = projectDraftToPlatform(restyled, ctx.platform).draft;
        // 합성이 말풍선 글자색을 함께 쓴다. 직접 고른 글자색은 되돌려 놓는다.
        const colors = { ...next.colors };
        const candidateSelections = { ...next.candidateSelections };
        for (const slot of ctx.slots) {
          if (slot.kind !== "color" || !isPinned(view, slot.role)) continue;
          if (view.colors[slot.id] === undefined) delete colors[slot.id]; else colors[slot.id] = view.colors[slot.id];
          if (view.candidateSelections[slot.id] === undefined) delete candidateSelections[slot.id]; else candidateSelections[slot.id] = view.candidateSelections[slot.id];
        }
        seedRoleDraft(restyled);
        replaceDraft({ ...next, colors, candidateSelections });
      }
      runCommand({ type: "apply-local-variant", values: variant.colors, themeMode: variant.themeMode, colorSeeds: variant.colorSeeds }, commandContext());
    });
    return true;
  }, []);

  return { propose, apply };
}
