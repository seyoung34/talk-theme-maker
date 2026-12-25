"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from "react";
import type { MobileSheetSnap } from "@/components/project/MobileEditSheet";
import type { ViewportMode } from "@/components/project/hooks/useViewportMode";
import { getBackgroundSourcePair } from "@/components/project/projectImporterHelpers";
import { getSectionGroups, isSlotVisibleInGroup, isSlotVisibleInSection } from "@/components/project/projectModel";
import type { ThemeAssetSlot } from "@/lib/theme/templates";
import type { ThemeSection, ThemeSlotGroup } from "@/lib/theme/types";

export type EditorNavigationOptions = {
  slots: ThemeAssetSlot[];
  authoringSlots: ThemeAssetSlot[];
  adminCompatibilitySlots: ThemeAssetSlot[];
  viewportMode: ViewportMode;
  /** 모바일 시트를 올리는 요청(그룹·슬롯 선택)에만 쓴다. 시트 상태 자체는 호출부가 가진다. */
  setMobileSheetSnap: Dispatch<SetStateAction<MobileSheetSnap>>;
  /** 이 키가 바뀌면 섹션·슬롯 기억을 비운다(다른 프로젝트·템플릿으로 바뀐 것이다). */
  memoryResetKey: string;
};

/** 부트스트랩·복구가 한 번에 되돌려 놓는 탐색 상태. 빠진 필드는 건드리지 않는다. */
export type EditorNavigationRestore = {
  activeSection?: ThemeSection;
  activeGroup?: ThemeSlotGroup;
  selectedSlotId?: string;
};

/**
 * 편집기의 탐색 상태: 섹션·그룹·선택 슬롯, 그리고 그 기억(섹션별 마지막 그룹, 그룹별 마지막 슬롯).
 *
 * 초안 값은 건드리지 않는다. 선택 규칙(기억 복원·그룹 보정·프리뷰 섹션 동기화)만 한곳에 둔다.
 */
export function useEditorNavigation({ slots, authoringSlots, adminCompatibilitySlots, viewportMode, setMobileSheetSnap, memoryResetKey }: EditorNavigationOptions) {
  const [activeSection, setActiveSection] = useState<ThemeSection>("main");
  const [previewSection, setPreviewSection] = useState<ThemeSection>("main");
  const [activeGroup, setActiveGroup] = useState<ThemeSlotGroup>("background");
  const [selectedSlotId, setSelectedSlotId] = useState<string | undefined>();
  const [selectionPulseKey, setSelectionPulseKey] = useState(0);
  const [localReviewOpen, setLocalReviewOpen] = useState(false);
  const sectionMemory = useRef<Partial<Record<ThemeSection, ThemeSlotGroup>>>({});
  const slotMemory = useRef<Record<string, string | undefined>>({});

  useEffect(() => setPreviewSection(activeSection), [activeSection]);

  const resetSelectionMemory = useCallback(() => {
    sectionMemory.current = {};
    slotMemory.current = {};
  }, []);
  useEffect(() => {
    resetSelectionMemory();
  }, [memoryResetKey, resetSelectionMemory]);

  const groups = useMemo(() => getSectionGroups(activeSection, authoringSlots), [activeSection, authoringSlots]);
  useEffect(() => {
    if (!groups.includes(activeGroup)) {
      setActiveGroup(groups[0] ?? "background");
    }
  }, [activeGroup, groups]);

  const selectableSlots = useMemo(
    () => [...authoringSlots, ...adminCompatibilitySlots],
    [adminCompatibilitySlots, authoringSlots],
  );
  const visibleSlots = useMemo(() => authoringSlots.filter((slot) => isSlotVisibleInSection(slot, activeSection) && isSlotVisibleInGroup(slot, activeGroup) && !(slot.kind === "color" && getBackgroundSourcePair(slot, authoringSlots))), [activeGroup, activeSection, authoringSlots]);
  const visibleCompatibilitySlots = useMemo(
    () => adminCompatibilitySlots.filter((slot) => isSlotVisibleInSection(slot, activeSection) && isSlotVisibleInGroup(slot, activeGroup)),
    [activeGroup, activeSection, adminCompatibilitySlots],
  );
  const rawSelectedSlot = selectableSlots.find((slot) => slot.id === selectedSlotId) ?? visibleSlots[0] ?? authoringSlots[0];
  const selectedSlot = (rawSelectedSlot && getBackgroundSourcePair(rawSelectedSlot, slots)?.imageSlot) ?? rawSelectedSlot;

  const pulseSelection = useCallback(() => setSelectionPulseKey((current) => current + 1), []);

  const selectSection = (section: ThemeSection) => {
    sectionMemory.current[activeSection] = activeGroup;
    slotMemory.current[`${activeSection}:${activeGroup}`] = selectedSlotId;
    setLocalReviewOpen(false);
    setActiveSection(section);
    setPreviewSection(section);
    const nextGroups = getSectionGroups(section, authoringSlots);
    const remembered = sectionMemory.current[section];
    const nextGroup = remembered && nextGroups.includes(remembered) ? remembered : nextGroups[0];
    if (nextGroup) setActiveGroup(nextGroup);
    const eligible = authoringSlots.filter((slot) => isSlotVisibleInSection(slot, section) && (!nextGroup || isSlotVisibleInGroup(slot, nextGroup)));
    const firstSlot = eligible.find((slot) => slot.id === slotMemory.current[`${section}:${nextGroup}`]) ?? eligible[0];
    setSelectedSlotId(firstSlot?.id);
    if (firstSlot) pulseSelection();
  };

  const selectGroup = (group: ThemeSlotGroup) => {
    slotMemory.current[`${activeSection}:${activeGroup}`] = selectedSlotId;
    setPreviewSection(activeSection);
    setActiveGroup(group);
    const eligible = authoringSlots.filter((slot) => isSlotVisibleInSection(slot, activeSection) && isSlotVisibleInGroup(slot, group));
    const firstSlot = eligible.find((slot) => slot.id === slotMemory.current[`${activeSection}:${group}`]) ?? eligible[0];
    setSelectedSlotId(firstSlot?.id);
    if (firstSlot) pulseSelection();
    if (viewportMode === "mobile") setMobileSheetSnap("half");
  };

  const revealSlot = (slot: ThemeAssetSlot) => {
    if (!isSlotVisibleInSection(slot, activeSection)) setActiveSection(slot.section);
    if (!isSlotVisibleInGroup(slot, activeGroup)) setActiveGroup(slot.group);
  };

  const focusSlot = (slotId: string | undefined) => {
    setLocalReviewOpen(false);
    setSelectedSlotId(slotId);
    if (slotId) pulseSelection();
  };

  const selectPreviewSlot = (slotId: string | undefined) => {
    focusSlot(slotId);
    const slot = slots.find((item) => item.id === slotId);
    if (!slot) return;
    setPreviewSection(isSlotVisibleInSection(slot, activeSection) ? activeSection : slot.section);
    revealSlot(slot);
    if (viewportMode === "mobile") setMobileSheetSnap("half");
  };

  /** 그룹 레일에서 슬롯을 눌렀을 때. 프리뷰도 그 슬롯이 보이는 섹션으로 옮긴다. */
  const selectRailSlot = (slot: ThemeAssetSlot) => {
    focusSlot(slot.id);
    setPreviewSection(isSlotVisibleInSection(slot, activeSection) ? activeSection : slot.section);
    revealSlot(slot);
  };

  const applyMobileSlotChange = (slot: ThemeAssetSlot) => {
    focusSlot(slot.id);
    revealSlot(slot);
    setMobileSheetSnap((current) => current === "collapsed" ? "half" : current);
  };

  const requestMobileSlotChange = (slot: ThemeAssetSlot) => {
    if (slot.id === selectedSlot?.id) return;
    applyMobileSlotChange(slot);
  };

  /** 복원·새로 시작처럼 탐색 상태를 한 번에 되돌릴 때. 선택 기억은 호출부가 필요할 때만 비운다. */
  const restoreNavigation = useCallback((restore: EditorNavigationRestore) => {
    if (restore.activeSection) {
      setActiveSection(restore.activeSection);
      // 위 effect를 기다리면 첫 커밋에서 이전 섹션의 미리보기가 한 번 그려진다.
      setPreviewSection(restore.activeSection);
    }
    if (restore.activeGroup) setActiveGroup(restore.activeGroup);
    setSelectedSlotId(restore.selectedSlotId);
  }, []);

  return {
    activeSection,
    activeGroup,
    previewSection,
    setPreviewSection,
    selectedSlotId,
    setSelectedSlotId,
    selectionPulseKey,
    pulseSelection,
    localReviewOpen,
    setLocalReviewOpen,
    groups,
    visibleSlots,
    visibleCompatibilitySlots,
    selectedSlot,
    resetSelectionMemory,
    restoreNavigation,
    selectSection,
    selectGroup,
    selectPreviewSlot,
    selectRailSlot,
    revealSlot,
    focusSlot,
    applyMobileSlotChange,
    requestMobileSlotChange,
  };
}

export type EditorNavigation = ReturnType<typeof useEditorNavigation>;
