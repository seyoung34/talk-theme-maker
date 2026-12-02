"use client";

import { applyPlatformColorAlpha } from "@/lib/theme/project/platformColor";
import { Delete, Grid3X3, KeyRound, RotateCcw } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { getResolvedColor, type SlotCandidateSelections } from "@/components/project/projectModel";
import { findBestFile, imageUrlForThemeFile, previewRoleFilesSignature } from "@/components/preview/previewResourceUtils";
import type { ThemeProjectAnalysis, ThemeProjectFile } from "@/lib/theme/project/types";
import type { ThemeAssetSlot, ThemeTemplate, ThemeTemplateId } from "@/lib/theme/templates";
import type { ThemeResourceRole } from "@/lib/theme/types";
import { themeColorContrast, themeColorToCss } from "@/lib/theme/color";
import { PreviewPhoneFrame } from "@/components/project/PreviewPhoneFrame";

type PasscodeMode = "number" | "pattern";
type RoleFiles = Partial<Record<ThemeResourceRole, ThemeProjectFile>>;
type RoleUrls = Partial<Record<ThemeResourceRole, string>>;

type PasscodePalette = {
  background: string;
  text: string;
  keypad: string;
  keypadPressed: string;
  keypadBackground: string;
  keypadPressedBackground: string;
  patternLine: string;
};

export function PasscodePreview({ analysis, slots, selectedSlotId, colors, selections, template, templateId, onSelectSlot, deviceFrame = false }: {
  analysis: ThemeProjectAnalysis;
  slots: ThemeAssetSlot[];
  selectedSlotId?: string;
  colors: Record<string, string | undefined>;
  selections: SlotCandidateSelections;
  template: ThemeTemplate;
  templateId: ThemeTemplateId;
  onSelectSlot?: (slotId: string) => void;
  deviceFrame?: boolean;
}) {
  const [mode, setMode] = useState<PasscodeMode>("number");
  const [enteredDigits, setEnteredDigits] = useState(0);
  const [pressedKey, setPressedKey] = useState<string | null>(null);
  const [patternNodes, setPatternNodes] = useState<number[]>([0, 1, 4, 7, 8]);
  const supportsPattern = analysis.summary.platform === "android";
  const files = useMemo(() => selectRoleFiles(analysis), [analysis]);
  const urls = useRoleUrls(files);
  const platform = analysis.summary.platform;
  const slotByRole = useMemo(() => Object.fromEntries(slots.map((slot) => [slot.role, slot])) as Partial<Record<ThemeResourceRole, ThemeAssetSlot>>, [slots]);

  const palette = useMemo<PasscodePalette>(() => {
    const getColor = (role: ThemeResourceRole, fallback: string) => applyPlatformColorAlpha(getResolvedColor(slotByRole[role], colors, selections, templateId, template, slots) ?? fallback, role, platform);
    return {
      background: getColor("passcode_background_color", "#ECEDEF"),
      text: getColor("passcode_color", "#111111"),
      keypad: getColor("passcode_keypad_color", "#111111"),
      keypadPressed: getColor("passcode_keypad_pressed_color", "#8A8F96"),
      keypadBackground: getColor("passcode_keypad_background_color", "#FFFFFF"),
      keypadPressedBackground: getColor("passcode_keypad_pressed_background_color", "#99E4E6E9"),
      patternLine: getColor("passcode_pattern_line_color", "#5C6066"),
    };
  }, [colors, platform, selections, slotByRole, slots, template, templateId]);

  useEffect(() => {
    if (selectedSlotId && selectedSlotId === slotByRole.passcode_pattern_line_color?.id) setMode("pattern");
  }, [selectedSlotId, slotByRole.passcode_pattern_line_color?.id]);

  useEffect(() => {
    if (!supportsPattern && mode !== "number") setMode("number");
  }, [mode, supportsPattern]);

  const selectRole = (role: ThemeResourceRole) => {
    const slot = slotByRole[role];
    if (slot) onSelectSlot?.(slot.id);
  };
  const resetSimulation = () => {
    setEnteredDigits(0);
    setPressedKey(null);
    setPatternNodes([]);
  };
  const deviceProps = {
    mode,
    backgroundUrl: urls.passcode_background,
    indicatorUrls: urls,
    keypadPressedImageUrl: urls.passcode_keypad_pressed_image,
    palette,
    slotByRole,
    selectedSlotId,
    enteredDigits,
    pressedKey,
    patternNodes,
    onSelectRole: selectRole,
    onDigitsChange: setEnteredDigits,
    onPressedKeyChange: setPressedKey,
    onPatternChange: setPatternNodes,
  };
  const warnings = getContrastWarnings(palette, Boolean(urls.passcode_background), mode);

  return (
    <section className={`relative h-full w-full min-h-0 pr-14 lg:pr-0 ${warnings.length ? "pb-14 lg:pb-0" : ""}`}>
      <div className="h-full min-h-0">
        <div className="grid h-full min-h-0 min-w-0 place-items-center [container-type:size]">
          {deviceFrame ? <PreviewPhoneFrame platform={platform}><PasscodeDevice {...deviceProps} /></PreviewPhoneFrame> : <div className="aspect-[1080/2340] w-[min(46.154cqh,100%)] max-h-full"><PasscodeDevice {...deviceProps} /></div>}
        </div>
        <div className="absolute right-0 top-1/2 -translate-y-1/2 lg:left-[calc(100%+8px)] lg:right-auto"><PasscodeToolbar mode={mode} supportsPattern={supportsPattern} onModeChange={setMode} onReset={resetSimulation} /></div>
      </div>
      {warnings.length ? <p role="status" className="absolute bottom-0 left-0 right-0 rounded-lg bg-neutral-100 px-3 py-2 text-[11px] font-semibold text-neutral-700 lg:left-auto lg:right-[calc(100%+8px)] lg:w-56">{warnings.join(" · ")}</p> : null}
    </section>
  );
}

function PasscodeToolbar({ mode, supportsPattern, onModeChange, onReset }: { mode: PasscodeMode; supportsPattern: boolean; onModeChange: (mode: PasscodeMode) => void; onReset: () => void }) {
  return (
    <div className="flex w-12 shrink-0 flex-col gap-1 rounded-[15px] border border-neutral-300 bg-neutral-100 p-[3px]">
      <div className="grid gap-1" role="group" aria-label="잠금 방식">
        <ModeButton active={mode === "number"} label="숫자" icon={<KeyRound size={14} />} onClick={() => onModeChange("number")} />
        {supportsPattern ? <ModeButton active={mode === "pattern"} label="패턴" icon={<Grid3X3 size={14} />} onClick={() => onModeChange("pattern")} /> : null}
      </div>
      <div className="flex items-center gap-1">
        <button type="button" className="grid size-10 place-items-center rounded-lg text-neutral-600 hover:bg-neutral-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tt-focus-ring" onClick={onReset} aria-label="입력 상태 초기화"><RotateCcw size={16} aria-hidden="true" /></button>
      </div>
    </div>
  );
}

function ModeButton({ active, label, icon, onClick }: { active: boolean; label: string; icon: React.ReactNode; onClick: () => void }) {
  return <button type="button" aria-pressed={active} onClick={onClick} className={`grid min-h-10 w-10 place-items-center rounded-lg py-1 text-[10px] font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tt-focus-ring ${active ? "bg-white text-neutral-900 shadow-sm" : "text-neutral-600"}`}>{icon}{label}</button>;
}

function PasscodeDevice({ mode, backgroundUrl, indicatorUrls, keypadPressedImageUrl, palette, slotByRole, selectedSlotId, enteredDigits, pressedKey, patternNodes, onSelectRole, onDigitsChange, onPressedKeyChange, onPatternChange }: {
  mode: PasscodeMode;
  backgroundUrl?: string;
  indicatorUrls: RoleUrls;
  keypadPressedImageUrl?: string;
  palette: PasscodePalette;
  slotByRole: Partial<Record<ThemeResourceRole, ThemeAssetSlot>>;
  selectedSlotId?: string;
  enteredDigits: number;
  pressedKey: string | null;
  patternNodes: number[];
  onSelectRole: (role: ThemeResourceRole) => void;
  onDigitsChange: (count: number) => void;
  onPressedKeyChange: (key: string | null) => void;
  onPatternChange: (nodes: number[]) => void;
}) {
  const backgroundSelected = Boolean(selectedSlotId && (selectedSlotId === slotByRole.passcode_background?.id || selectedSlotId === slotByRole.passcode_background_color?.id));
  return (
    <div data-passcode-device className="relative h-full w-full overflow-hidden rounded-[30px] border border-transparent transition" style={{ backgroundColor: themeColorToCss(palette.background) }} onClick={() => onSelectRole(backgroundUrl ? "passcode_background" : "passcode_background_color")}>
      {/* 실기기에서 잠금화면 배경 이미지는 화면 전체가 아니라 키패드 위쪽 영역에만 들어가고, 그 영역 비율은 대략 16:10이다. */}
      <div className="grid h-full grid-rows-[minmax(0,16fr)_minmax(0,10fr)]">
        <PasscodeHeader mode={mode} palette={palette} backgroundUrl={backgroundUrl} enteredDigits={enteredDigits} indicatorUrls={indicatorUrls} selectedSlotId={selectedSlotId} slotByRole={slotByRole} onSelectRole={onSelectRole} />
        {mode === "number" ? (
          <NumberPad palette={palette} pressedImageUrl={keypadPressedImageUrl} selectedSlotId={selectedSlotId} slotByRole={slotByRole} enteredDigits={enteredDigits} pressedKey={pressedKey} onSelectRole={onSelectRole} onDigitsChange={onDigitsChange} onPressedKeyChange={onPressedKeyChange} />
        ) : (
          <PatternPad palette={palette} selectedSlotId={selectedSlotId} slotByRole={slotByRole} nodes={patternNodes} onSelectRole={onSelectRole} onChange={onPatternChange} />
        )}
      </div>
      {backgroundSelected ? <div aria-hidden="true" data-passcode-background-selection className="pointer-events-none absolute inset-0 rounded-[29px] ring-2 ring-inset ring-tt-selection" /> : null}
    </div>
  );
}

function PasscodeHeader({ mode, palette, backgroundUrl, enteredDigits, indicatorUrls, selectedSlotId, slotByRole, onSelectRole }: { mode: PasscodeMode; palette: PasscodePalette; backgroundUrl?: string; enteredDigits: number; indicatorUrls: RoleUrls; selectedSlotId?: string; slotByRole: Partial<Record<ThemeResourceRole, ThemeAssetSlot>>; onSelectRole: (role: ThemeResourceRole) => void }) {
  return (
    <div className={`grid min-h-0 content-center justify-items-center gap-3 overflow-hidden bg-cover bg-center px-7 text-center ${selectedSlotId === slotByRole.passcode_color?.id ? "ring-2 ring-inset ring-tt-selection" : ""}`} style={{ color: themeColorToCss(palette.text), backgroundImage: backgroundUrl ? `url(${backgroundUrl})` : undefined }}>
      <button type="button" className="grid gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tt-focus-ring" onClick={(event) => { event.stopPropagation(); onSelectRole("passcode_color"); }}>
        <strong className="text-[21px] font-semibold leading-none">암호</strong>
        {mode === "number" ? <span className="text-[11px] font-medium leading-none opacity-65">카카오톡 암호를 입력해주세요.</span> : <span className="text-[11px] font-medium leading-none opacity-65">잠금해제 패턴을 입력해주세요.</span>}
      </button>
      {mode === "number" ? <PasscodeIndicators enteredDigits={enteredDigits} urls={indicatorUrls} selectedSlotId={selectedSlotId} slotByRole={slotByRole} onSelectRole={onSelectRole} /> : null}
    </div>
  );
}

function PasscodeIndicators({ enteredDigits, urls, selectedSlotId, slotByRole, onSelectRole }: { enteredDigits: number; urls: RoleUrls; selectedSlotId?: string; slotByRole: Partial<Record<ThemeResourceRole, ThemeAssetSlot>>; onSelectRole: (role: ThemeResourceRole) => void }) {
  return <div className="flex items-center justify-center gap-2 min-h-10" aria-label={`${enteredDigits}자리 입력됨`}>{Array.from({ length: 4 }).map((_, index) => {
    const position = index + 1;
    const checked = index < enteredDigits;
    const role = `passcode_indicator_${position}${checked ? "_checked" : ""}` as ThemeResourceRole;
    const src = urls[role];
    const selected = selectedSlotId === slotByRole[role]?.id;
    return <button key={position} type="button" className={`grid size-10 place-items-center rounded-lg transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tt-focus-ring ${selected ? "ring-2 ring-tt-selection" : ""}`} aria-label={`${position}번째 암호 ${checked ? "입력" : "기본"} 이미지`} onClick={(event) => { event.stopPropagation(); onSelectRole(role); }}>{src ? <img src={src} alt="" className="object-contain size-10" /> : <span className={`size-2.5 rounded-full border border-current ${checked ? "bg-current" : "bg-transparent opacity-45"}`} />}</button>;
  })}</div>;
}

function NumberPad({ palette, pressedImageUrl, selectedSlotId, slotByRole, enteredDigits, pressedKey, onSelectRole, onDigitsChange, onPressedKeyChange }: {
  palette: PasscodePalette;
  pressedImageUrl?: string;
  selectedSlotId?: string;
  slotByRole: Partial<Record<ThemeResourceRole, ThemeAssetSlot>>;
  enteredDigits: number;
  pressedKey: string | null;
  onSelectRole: (role: ThemeResourceRole) => void;
  onDigitsChange: (count: number) => void;
  onPressedKeyChange: (key: string | null) => void;
}) {
  const keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "delete"];
  const selected = ["passcode_keypad_color", "passcode_keypad_pressed_color", "passcode_keypad_background_color", "passcode_keypad_pressed_background_color", "passcode_keypad_pressed_image"].some((role) => selectedSlotId === slotByRole[role as ThemeResourceRole]?.id);
  return (
    <div className={`grid min-h-0 grid-cols-3 content-end gap-x-7 gap-y-2 overflow-hidden px-8 pb-5 pt-3 ${selected ? "ring-2 ring-inset ring-tt-selection/65" : ""}`} style={{ backgroundColor: themeColorToCss(palette.keypadBackground) }}>
      {keys.map((key, index) => key === "" ? <span key={`blank-${index}`} /> : (
        <button key={key} type="button" aria-label={key === "delete" ? "한 자리 지우기" : `${key} 입력`} className="grid size-10 place-items-center justify-self-center rounded-full text-[17px] font-semibold transition duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tt-focus-ring" style={{ color: themeColorToCss(pressedKey === key && !pressedImageUrl ? palette.keypadPressed : palette.keypad), backgroundColor: pressedKey === key && !pressedImageUrl ? themeColorToCss(palette.keypadPressedBackground) : "transparent", backgroundImage: pressedKey === key && pressedImageUrl ? `url(${pressedImageUrl})` : undefined, backgroundPosition: "center", backgroundRepeat: "no-repeat", backgroundSize: "contain" }}
          onPointerDown={() => onPressedKeyChange(key)} onPointerUp={() => onPressedKeyChange(null)} onPointerCancel={() => onPressedKeyChange(null)} onPointerLeave={() => { if (pressedKey === key) onPressedKeyChange(null); }}
          onClick={(event) => { event.stopPropagation(); if (selectedSlotId !== slotByRole.passcode_keypad_pressed_image?.id) onSelectRole("passcode_keypad_color"); onDigitsChange(key === "delete" ? Math.max(0, enteredDigits - 1) : Math.min(4, enteredDigits + 1)); }}>
          {key === "delete" ? <Delete className="size-4" aria-hidden="true" /> : key}
        </button>
      ))}
    </div>
  );
}

function PatternPad({ palette, selectedSlotId, slotByRole, nodes, onSelectRole, onChange }: { palette: PasscodePalette; selectedSlotId?: string; slotByRole: Partial<Record<ThemeResourceRole, ThemeAssetSlot>>; nodes: number[]; onSelectRole: (role: ThemeResourceRole) => void; onChange: (nodes: number[]) => void }) {
  const [drawing, setDrawing] = useState(false);
  const points = nodes.map((node) => `${30 + (node % 3) * 60},${30 + Math.floor(node / 3) * 60}`).join(" ");
  const selected = selectedSlotId === slotByRole.passcode_pattern_line_color?.id || selectedSlotId === slotByRole.passcode_keypad_color?.id || selectedSlotId === slotByRole.passcode_keypad_background_color?.id;
  const addNode = (node: number) => onChange(nodes.includes(node) ? nodes : [...nodes, node]);
  return (
    <div className={`grid min-h-0 content-center overflow-hidden px-8 pb-6 pt-4 ${selected ? "ring-2 ring-inset ring-tt-selection/65" : ""}`} style={{ backgroundColor: themeColorToCss(palette.keypadBackground) }} onPointerUp={() => setDrawing(false)} onPointerLeave={() => setDrawing(false)}>
      <div className="relative mx-auto grid aspect-square w-full max-w-[170px] grid-cols-3 place-items-center" onClick={(event) => { event.stopPropagation(); onSelectRole("passcode_pattern_line_color"); }}>
        <svg className="absolute inset-0 pointer-events-none size-full" viewBox="0 0 180 180" aria-hidden="true"><polyline points={points} fill="none" stroke={themeColorToCss(palette.patternLine)} strokeLinecap="round" strokeLinejoin="round" strokeWidth="5" /></svg>
        {Array.from({ length: 9 }).map((_, index) => {
          const active = nodes.includes(index);
          return <button key={index} type="button" className="z-10 grid size-11 place-items-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tt-focus-ring" aria-label={`패턴 점 ${index + 1}`} aria-pressed={active} onPointerDown={(event) => { event.stopPropagation(); setDrawing(true); onChange([index]); onSelectRole("passcode_keypad_color"); }} onPointerEnter={() => { if (drawing) addNode(index); }} onClick={(event) => event.stopPropagation()}><span className={`block rounded-full transition ${active ? "size-4 ring-4 ring-current/20" : "size-3"}`} style={{ backgroundColor: themeColorToCss(palette.keypad), color: themeColorToCss(palette.keypad) }} /></button>;
        })}
      </div>
    </div>
  );
}

function selectRoleFiles(analysis: ThemeProjectAnalysis): RoleFiles {
  const roles: ThemeResourceRole[] = ["passcode_background", "passcode_indicator_1", "passcode_indicator_1_checked", "passcode_indicator_2", "passcode_indicator_2_checked", "passcode_indicator_3", "passcode_indicator_3_checked", "passcode_indicator_4", "passcode_indicator_4_checked", "passcode_keypad_pressed_image"];
  return Object.fromEntries(roles.map((role) => [role, findBestFile(analysis, role)])) as RoleFiles;
}

function useRoleUrls(files: RoleFiles): RoleUrls {
  const fileSignature = previewRoleFilesSignature(files);
  const [urls, setUrls] = useState<RoleUrls>({});
  useEffect(() => {
    let cancelled = false;
    const objectUrls: string[] = [];
    async function load() {
      const nextUrls: RoleUrls = {};
      for (const [role, file] of Object.entries(files) as Array<[ThemeResourceRole, ThemeProjectFile | undefined]>) {
        if (!file) continue;
        const nextUrl = await imageUrlForThemeFile(file, false);
        nextUrls[role] = nextUrl;
        if (nextUrl.startsWith("blob:")) objectUrls.push(nextUrl);
      }
      if (!cancelled) setUrls(nextUrls);
    }
    void load();
    return () => { cancelled = true; objectUrls.forEach((url) => URL.revokeObjectURL(url)); };
  }, [fileSignature]);
  return urls;
}

function getContrastWarnings(palette: PasscodePalette, hasBackgroundImage: boolean, mode: PasscodeMode) {
  const warnings: string[] = [];
  if (!hasBackgroundImage && themeColorContrast(palette.text, palette.background) < 3) warnings.push("제목과 배경의 대비가 낮습니다.");
  if (themeColorContrast(palette.keypad, palette.keypadBackground) < 3) warnings.push("키패드 숫자가 잘 보이지 않을 수 있습니다.");
  if (mode === "pattern" && !hasBackgroundImage && themeColorContrast(palette.patternLine, palette.background) < 2) warnings.push("패턴 선과 배경이 유사합니다.");
  return warnings;
}
