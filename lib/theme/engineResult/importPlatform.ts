import { baseCandidateId, ownedId } from "@/lib/theme/role/ownedId";
import { themeColorContrast, withThemeColorAlpha } from "@/lib/theme/color";
import { disabledImageCandidateId, getImageColorFallbackRole, getInitialSlotCandidateSelections, getResolvedColor, type SlotCandidateSelections, type SlotColors, type SlotUploads } from "@/lib/theme/project/state";
import { getThemeSlots, getThemeTemplate } from "@/lib/theme/templates";
import { templateNameMaxLength, validateTemplateName } from "@/lib/theme/templateName";
import type { ThemePlatform } from "@/lib/theme/types";
import { draftColorSeeds, resolveEngineColorSeeds } from "@/lib/theme/engineResult/colorIntent";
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
  /** `colorIntent.overrides` 중 바탕(`against`)에서 4.5:1에 못 미치는 색. 값은 그대로 지킨다. */
  lowContrastOverrides: string[];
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
  // `colorIntent`가 있으면 슬롯 색은 고정값이 아니다. 고정하는 것은 override뿐이고 나머지는 시드로 다시 계산한다.
  const intent = manifest.colorIntent;
  const overrides = new Map((intent?.overrides ?? []).map((override) => [override.role as string, override]));
  const fixedColors: Partial<Record<string, string>> = intent
    ? Object.fromEntries([...overrides].map(([role, { hex }]) => [role, hex]))
    : Object.fromEntries(manifest.slots[platform].flatMap(slot => slot.status === "color" ? [[slot.role, slot.hex]] : []));
  const surfaces = intent ? resolveEngineColorSeeds(manifest) : {};
  const fallbackSurface = isDark ? darkThemeSurface : template.defaults.mainBackground;
  const mainSurface = fixedColors.main_background_color ?? surfaces.mainSurface ?? fallbackSurface;
  const fallbackColors: Partial<Record<string, string>> = isDark || intent ? buildMainPaletteRecommendations(slots, {
    themeMode: isDark ? "dark" : "light", fixedColors, imageActive: false, palette: null,
    currentBackground: mainSurface, backgroundIsAuto: Boolean(intent) && !fixedColors.main_background_color,
    currentChatBackground: fixedColors.chat_background_color ?? surfaces.chatSurface ?? (intent ? mainSurface : fallbackSurface),
    seeds: draftColorSeeds(manifest),
    passcodeFixed: { background: fixedColors.passcode_background_color, keypadBackground: fixedColors.passcode_keypad_background_color, text: fixedColors.passcode_color },
    templateAccent: manifest.plan.palette.find(color => /^#[0-9a-f]{6}$/i.test(color)) ?? "#9CA8FF",
    chatImageActive: false, chatPalette: null, passcodeImageActive: false, passcodePalette: null,
  }) : {};
  const fillDefault = (slotId: string) => {
    const appSlot = slotsById.get(slotId)!;
    if (!isDark && !intent) return;
    // 일반 테마와 같은 흐름이다: 레시피 슬롯은 자동 연동, 파생 슬롯은 저장하지 않고 기준 색을 따라간다.
    // 둘 다 없는 슬롯만 템플릿의 밝은 기본색 대신 어두운 값을 일반 색으로 담는다.
    if (appSlot.kind === "color" && !getDerivedColorRule(appSlot.role) && fallbackColors[slotId]) {
      colors[slotId] = fallbackColors[slotId];
      candidateSelections[slotId] = appSlot.autoColorRecipe ? autoMainPaletteCandidateId : baseCandidateId(appSlot);
    } else if (isDark && getImageColorFallbackRole(appSlot.role)) candidateSelections[slotId] = disabledImageCandidateId;
  };
  const report: EngineImportReport = { uploads: 0, colors: 0, appDefault: 0, bubbleMaterial: 0, missing: [], lowContrastOverrides: [] };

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
        if (intent) {
          fillDefault(slot.slotId);
          // 이미지가 있어야 정해지는 색(말풍선 글자)은 편집기가 계산할 때까지 엔진 색을 보여 준다.
          if (appSlot.autoColorRecipe) colors[slot.slotId] ??= slot.hex;
          report.appDefault += 1;
          break;
        }
        colors[slot.slotId] = slot.alpha !== undefined && slot.alpha < 1 ? withThemeColorAlpha(slot.hex, slot.alpha) : slot.hex;
        if (isDark) candidateSelections[slot.slotId] = baseCandidateId(appSlot);
        report.colors += 1;
        break;
      }
      case "app-default":
        fillDefault(slot.slotId);
        report.appDefault += 1;
        break;
      case "bubble-material":
        report.bubbleMaterial += 1;
        break;
      case "missing":
        fillDefault(slot.slotId);
        report.missing.push({ slotId: slot.slotId, role: slot.role, reason: slot.reason });
        break;
    }
  }
  for (const appSlot of slots) {
    const override = appSlot.kind === "color" ? overrides.get(appSlot.role) : undefined;
    if (!override) continue;
    colors[appSlot.id] = override.hex;
    candidateSelections[appSlot.id] = baseCandidateId(appSlot);
    report.colors += 1;
  }
  for (const { role, hex, against } of overrides.values()) {
    const surface = against && getResolvedColor(slots.find((slot) => slot.role === against), colors, candidateSelections, "basic", template, slots);
    if (surface && themeColorContrast(hex, surface) < 4.5) report.lowContrastOverrides.push(`${role}: ${against} 위에서 대비가 ${themeColorContrast(hex, surface).toFixed(2)}입니다`);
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
