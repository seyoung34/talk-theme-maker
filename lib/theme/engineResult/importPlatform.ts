import { baseCandidateId, ownedId } from "@/lib/theme/role/ownedId";
import { withThemeColorAlpha } from "@/lib/theme/color";
import { disabledImageCandidateId, getImageColorFallbackRole, getInitialSlotCandidateSelections, type SlotCandidateSelections, type SlotColors, type SlotUploads } from "@/lib/theme/project/state";
import { getThemeSlots, getThemeTemplate } from "@/lib/theme/templates";
import { templateNameMaxLength, validateTemplateName } from "@/lib/theme/templateName";
import type { ThemePlatform } from "@/lib/theme/types";
import type { EngineResultManifest } from "@/lib/theme/engineResult/manifest";

import { autoMainPaletteCandidateId, buildMainPaletteRecommendations } from "@/lib/theme/autoColor";
import { darkThemeSurface } from "@/lib/theme/themeMode";
import { getDerivedColorRule } from "@/lib/theme/project/colorInheritance";

export type EngineImportReport = {
  /** 업로드 항목을 만든 이미지 슬롯 수. */
  uploads: number;
  /** 색을 옮긴 슬롯 수. */
  colors: number;
  /** 엔진이 건드리지 않아 앱 기본값을 쓰는 슬롯 수. */
  appDefault: number;
  /** 말풍선 재료로 남겨 둔 슬롯 수(플랫폼마다 4). */
  bubbleMaterial: number;
  /** 엔진이 만들지 못한 슬롯. */
  missing: { slotId: string; role: string; reason: string }[];
};

export const defaultEngineTemplateName = "AI 테마";

/** 한 플랫폼 슬롯 목록을 읽은 결과. `engineResultToUserTemplate`과 `engineResultToRoleDraft`가 같은 규칙을 쓰도록 한 곳에 둔다. */
export type EnginePlatformImport = {
  uploads: SlotUploads;
  colors: SlotColors;
  candidateSelections: SlotCandidateSelections;
  report: EngineImportReport;
  issues: string[];
};

export function importEnginePlatform(manifest: EngineResultManifest, platform: ThemePlatform, files: ReadonlyMap<string, Blob>): EnginePlatformImport {
  const slots = getThemeSlots(platform);
  const slotsById = new Map(slots.map((slot) => [slot.id, slot]));
  const template = getThemeTemplate("basic");
  const assetsByPath = new Map(manifest.assets.map((asset) => [asset.path, asset]));

  const issues: string[] = [];
  const uploads: SlotUploads = {};
  const colors: SlotColors = {};
  // 새 프로젝트와 같은 시작 선택에서 출발한다. 엔진이 건드린 슬롯만 아래에서 바꾼다.
  const candidateSelections = getInitialSlotCandidateSelections(slots, "basic", template);
  const isDark = manifest.plan.mode === "dark";
  const fixedColors = Object.fromEntries(manifest.slots[platform].flatMap(slot => slot.status === "color" ? [[slot.role, slot.hex]] : []));
  const fallbackColors = isDark ? buildMainPaletteRecommendations(slots, {
    themeMode: "dark", fixedColors, imageActive: false, palette: null,
    currentBackground: fixedColors.main_background_color ?? darkThemeSurface, backgroundIsAuto: false,
    currentChatBackground: fixedColors.chat_background_color ?? darkThemeSurface,
    templateAccent: manifest.plan.palette.find(color => /^#[0-9a-f]{6}$/i.test(color)) ?? "#9CA8FF",
    chatImageActive: false, chatPalette: null, passcodeImageActive: false, passcodePalette: null,
  }) : {};
  const fillDarkDefault = (slotId: string) => {
    const appSlot = slotsById.get(slotId)!;
    if (!isDark) return;
    // 일반 테마와 같은 흐름이다: 레시피 슬롯은 자동 연동, 파생 슬롯은 저장하지 않고 기준 색을 따라간다.
    // 둘 다 없는 슬롯만 템플릿의 밝은 기본색 대신 어두운 값을 일반 색으로 담는다.
    if (appSlot.kind === "color" && !getDerivedColorRule(appSlot.role) && fallbackColors[slotId]) {
      colors[slotId] = fallbackColors[slotId];
      candidateSelections[slotId] = appSlot.autoColorRecipe ? autoMainPaletteCandidateId : baseCandidateId(appSlot);
    } else if (getImageColorFallbackRole(appSlot.role)) candidateSelections[slotId] = disabledImageCandidateId;
  };
  const report: EngineImportReport = { uploads: 0, colors: 0, appDefault: 0, bubbleMaterial: 0, missing: [] };

  for (const slot of manifest.slots[platform]) {
    const appSlot = slotsById.get(slot.slotId);
    if (!appSlot || appSlot.role !== slot.role || appSlot.platform !== platform) {
      issues.push(`${slot.slotId}: ${platform} 원본 매니페스트의 슬롯과 맞지 않습니다`);
      continue;
    }
    switch (slot.status) {
      case "generated":
      case "kit":
      case "code-background": {
        if (appSlot.kind === "color") { issues.push(`${slot.slotId}: 색 슬롯에 이미지가 지정되었습니다`); break; }
        const blob = files.get(slot.assetPath);
        const asset = assetsByPath.get(slot.assetPath);
        if (!blob || !asset) { issues.push(`${slot.slotId}: ${slot.assetPath} 파일이 없습니다`); break; }
        if (blob.size !== asset.bytes) { issues.push(`${slot.slotId}: ${slot.assetPath} 크기가 매니페스트(${asset.bytes}바이트)와 다릅니다(${blob.size}바이트)`); break; }
        // 같은 에셋이 슬롯 여러 곳에 쓰일 수 있어(채팅방·메인 배경) 슬롯마다 File을 따로 만든다.
        const file = new File([blob], slot.fileName, { type: asset.mediaType });
        const uploadId = ownedId(slot.slotId, "upload", `engine-${manifest.jobId}-r${manifest.revision}`);
        uploads[slot.slotId] = [{ id: uploadId, file, source: "user" }];
        candidateSelections[slot.slotId] = uploadId;
        report.uploads += 1;
        break;
      }
      case "color": {
        if (appSlot.kind !== "color") { issues.push(`${slot.slotId}: 이미지 슬롯에 색이 지정되었습니다`); break; }
        colors[slot.slotId] = slot.alpha !== undefined && slot.alpha < 1 ? withThemeColorAlpha(slot.hex, slot.alpha) : slot.hex;
        if (isDark) candidateSelections[slot.slotId] = baseCandidateId(appSlot);
        report.colors += 1;
        break;
      }
      case "app-default":
        fillDarkDefault(slot.slotId);
        report.appDefault += 1;
        break;
      case "bubble-material":
        report.bubbleMaterial += 1;
        break;
      case "missing":
        fillDarkDefault(slot.slotId);
        report.missing.push({ slotId: slot.slotId, role: slot.role, reason: slot.reason });
        break;
    }
  }
  return { uploads, colors, candidateSelections, report, issues };
}

/** 저장 함수가 던지지 않는 이름만 만든다: 제어 문자 제거, 25자 이내, 비면 기본 이름. */
export function pickTemplateName(...candidates: (string | undefined)[]): string {
  for (const candidate of candidates) {
    if (!candidate) continue;
    const cleaned = Array.from(candidate.replace(/[\u0000-\u001f\u007f]+/g, " ").trim()).slice(0, templateNameMaxLength).join("").trim();
    if (!validateTemplateName(cleaned).error) return cleaned;
  }
  return defaultEngineTemplateName;
}
