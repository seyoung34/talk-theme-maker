"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import type { ActiveSystemTemplate } from "@/components/project/editorTypes";
import { createDefaultSystemTemplateMetadata, getSystemTemplateDialogInitialization } from "@/components/project/systemTemplateMetadata";
import type { EditorSystemTemplateMetadata } from "@/lib/theme/project/draft";
import type { SystemTemplatePricingType, SystemTemplateStatus, SystemTemplateVisibility } from "@/lib/theme/systemTemplates";

/**
 * 관리자 시스템 템플릿 저장 폼.
 *
 * 초안 바깥의 폼 상태지만 저장 전까지 메모리에만 있으므로 변경 감지·자동 저장 서명에 함께 들어간다
 * (`metadata`). 사용자 편집기(`mode="user"`)에서는 `metadata`가 null이다.
 */
export function useAdminTemplateForm({ isAdminMode }: { isAdminMode: boolean }) {
  const [systemSaveDialogOpen, setSystemSaveDialogOpen] = useState(false);
  const [systemTitle, setSystemTitle] = useState("");
  const [systemDescription, setSystemDescription] = useState("");
  const [systemTags, setSystemTags] = useState("");
  const [systemStatus, setSystemStatus] = useState<SystemTemplateStatus>("draft");
  const [systemVisibility, setSystemVisibility] = useState<SystemTemplateVisibility>("private");
  const [systemPricingType, setSystemPricingType] = useState<SystemTemplatePricingType>("free");
  const [systemPriceAmount, setSystemPriceAmount] = useState("");
  const [systemCreditCost, setSystemCreditCost] = useState("");
  // 자동 저장에서 복원한 폼과 한 번이라도 열었던 폼은 저장된 메타데이터로 다시 초기화하지 않는다.
  const initializedRef = useRef(false);

  const current = useMemo<EditorSystemTemplateMetadata>(
    () => ({
      title: systemTitle,
      description: systemDescription,
      tags: systemTags,
      status: systemStatus,
      visibility: systemVisibility,
      pricingType: systemPricingType,
      priceAmount: systemPriceAmount,
      creditCost: systemCreditCost,
    }),
    [systemCreditCost, systemDescription, systemPriceAmount, systemPricingType, systemStatus, systemTags, systemTitle, systemVisibility],
  );
  const metadata = isAdminMode ? current : null;

  const applyMetadata = useCallback((next: EditorSystemTemplateMetadata) => {
    setSystemTitle(next.title);
    setSystemDescription(next.description);
    setSystemTags(next.tags);
    setSystemStatus(next.status);
    setSystemVisibility(next.visibility);
    setSystemPricingType(next.pricingType);
    setSystemPriceAmount(next.priceAmount);
    setSystemCreditCost(next.creditCost);
  }, []);

  /** 새로 시작할 때의 기본값. 관리자는 기본 값으로 채우고 이미 초기화된 폼으로 표시한다. */
  const resetToDefault = useCallback((templateName: string) => {
    if (!isAdminMode) {
      initializedRef.current = false;
      return null;
    }
    const defaults = createDefaultSystemTemplateMetadata(templateName);
    applyMetadata(defaults);
    initializedRef.current = true;
    return defaults;
  }, [applyMetadata, isAdminMode]);

  /** 저장 대화상자를 처음 열 때만 서버에 저장된 값(없으면 현재 입력)으로 폼을 채운다. */
  const initializeForDialog = useCallback((activeSystemTemplate: ActiveSystemTemplate | null, fallbackTitle: string) => {
    const initial = getSystemTemplateDialogInitialization({ activeSystemTemplate, current, fallbackTitle, initialized: initializedRef.current });
    if (!initial) return;
    applyMetadata(initial);
    initializedRef.current = true;
  }, [applyMetadata, current]);

  return {
    metadata,
    applyMetadata,
    initializedRef,
    resetToDefault,
    initializeForDialog,
    systemSaveDialogOpen,
    setSystemSaveDialogOpen,
    systemTitle,
    systemDescription,
    systemTags,
    systemStatus,
    systemVisibility,
    systemPricingType,
    systemPriceAmount,
    systemCreditCost,
    setSystemTitle,
    setSystemDescription,
    setSystemTags,
    setSystemStatus,
    setSystemVisibility,
    setSystemPricingType,
    setSystemPriceAmount,
    setSystemCreditCost,
  };
}
