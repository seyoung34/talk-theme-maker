"use client";

import { useEffect, useRef } from "react";
import type { ActiveSystemTemplate, ActiveUserTemplate } from "@/components/project/editorTypes";
import { trackAnalyticsEvent } from "@/lib/analytics/ga4";
import type { ThemeTemplateId } from "@/lib/theme/templates";
import type { ThemePlatform } from "@/lib/theme/types";

/** 편집기가 준비되면 출처·플랫폼 조합마다 한 번만 `editor_ready`를 보낸다. */
export function useEditorReadyAnalytics({ loadReady, activeSystemTemplate, activeUserTemplate, templateId, platform }: {
  loadReady: boolean;
  activeSystemTemplate: ActiveSystemTemplate | null;
  activeUserTemplate: ActiveUserTemplate | null;
  templateId: ThemeTemplateId;
  platform: ThemePlatform;
}) {
  const sentKeyRef = useRef<string | null>(null);
  useEffect(() => {
    if (!loadReady) return;
    const templateSource = activeSystemTemplate ? "system" : activeUserTemplate ? "user" : "base";
    const templateKey = activeSystemTemplate ? `system:${activeSystemTemplate.bundleId ?? activeSystemTemplate.id}` : activeUserTemplate ? "user_template" : templateId;
    const key = `${templateSource}:${templateKey}:${platform}`;
    if (sentKeyRef.current === key) return;
    sentKeyRef.current = key;
    trackAnalyticsEvent("editor_ready", { template_key: templateKey, template_source: templateSource, platform });
  }, [activeSystemTemplate, activeUserTemplate, loadReady, platform, templateId]);
}
