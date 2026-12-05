"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { AiReadyCallout } from "./AiReadyCallout";
import * as Tooltip from "@radix-ui/react-tooltip";
import { motion, useReducedMotion } from "motion/react";
import { spring } from "@/lib/motion";
import { AppWindow, Dock, House, LockKeyhole, MessageSquare, CircleEllipsis, PanelLeftOpen, PanelLeftClose, Settings } from "lucide-react";
import { SelectionIndicator } from "@/components/common/SelectionIndicator";
import { isSlotVisibleInSection, sectionLabels, sectionOrder } from "@/components/project/projectModel";
import type { ThemeAssetSlot } from "@/lib/theme/templates";
import type { ThemeSection } from "@/lib/theme/types";

export function ProjectSectionRail({
  activeSection,
  slots,
  onSelectSection,
  variant = "full",
  drawerContent,
  devPreview = false,
  onOpenSettings,
  localReview,
  drawerBadge,
  onDrawerOpenChange,
  openRequest,
}: {
  activeSection: ThemeSection;
  slots: ThemeAssetSlot[];
  onSelectSection: (section: ThemeSection) => void;
  variant?: "full" | "chips";
  drawerContent?: ReactNode;
  devPreview?: boolean;
  onOpenSettings?: () => void;
  localReview?: { active: boolean; onSelect: () => void };
  drawerBadge?: { busy?: boolean; ready?: boolean; resultKey?: string };
  onDrawerOpenChange?: (open: boolean) => void;
  openRequest?: number;
}) {
  const [drawerWidth, setDrawerWidth] = useState(360);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerDragging, setDrawerDragging] = useState(false);
  const [drawerMax, setDrawerMax] = useState(800);
  const railRef = useRef<HTMLDivElement>(null);
  const reducedMotion = useReducedMotion();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const drawerWidthRef = useRef(drawerWidth);
  drawerWidthRef.current = drawerWidth;
  const lastOpenRequestRef = useRef(0);
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("tt-side-panel") ?? "null");
      if (Number.isFinite(saved?.width)) setDrawerWidth(Math.max(280, saved.width));
      if (typeof saved?.open === "boolean") setDrawerOpen(saved.open);
    } catch { /* Storage can be unavailable. */ }
  }, []);
  useEffect(() => {
    if (!openRequest || openRequest <= 0 || openRequest === lastOpenRequestRef.current) return;
    lastOpenRequestRef.current = openRequest;
    setDrawerOpen(true);
    try { localStorage.setItem("tt-side-panel", JSON.stringify({ width: drawerWidthRef.current, open: true })); } catch { /* Keep the controls usable. */ }
  }, [openRequest]);
  useEffect(() => {
    onDrawerOpenChange?.(drawerOpen);
  }, [drawerOpen, onDrawerOpenChange]);
  useEffect(() => {
    const stage = railRef.current?.parentElement?.parentElement;
    if (!stage) return;
    const update = () => setDrawerMax(Math.max(280, (stage.clientWidth || window.innerWidth) - 116));
    update();
    const observer = new ResizeObserver(update);
    observer.observe(stage);
    return () => observer.disconnect();
  }, [panelContentAvailable(drawerContent, devPreview)]);
  const effectiveWidth = Math.min(drawerWidth, drawerMax);
  const saveDrawer = (nextWidth: number, open: boolean) => {
    setDrawerWidth(nextWidth);
    setDrawerOpen(open);
    try { localStorage.setItem("tt-side-panel", JSON.stringify({ width: nextWidth, open })); } catch { /* Keep the controls usable. */ }
  };
  const closeDrawer = () => { saveDrawer(drawerWidth, false); triggerRef.current?.focus(); };
  const panelContent = drawerContent ?? (devPreview ? <p className="p-4 text-sm text-tt-ink-soft">AI 요청·에셋 패널이 여기에 들어옵니다</p> : null);
  const visibleSections = sectionOrder.filter((section) => slots.some((slot) => isSlotVisibleInSection(slot, section)));

  const sizingClass = variant === "chips" ? "min-h-10 shrink-0 gap-2 px-3 py-2 whitespace-nowrap" : "min-h-12 min-w-[116px] gap-2.5 px-3 py-2.5 lg:min-w-0";
  const sectionButtons = visibleSections.map((section) => (
    <button
      key={section}
      type="button"
      className={`flex items-center rounded-xl border text-left ${sizingClass} ${variant === "chips" ? `transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tt-focus-ring ${activeSection === section ? "border-tt-line-strong bg-tt-surface-quiet text-tt-ink shadow-none" : "border-tt-line bg-tt-surface-faint text-tt-ink-soft hover:border-tt-line-strong hover:bg-tt-surface hover:text-tt-ink"}` : `tt-press transition-colors duration-[var(--tt-duration-panel)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tt-focus-ring ${activeSection === section ? "border-tt-line-strong bg-tt-surface-quiet text-tt-ink" : "border-tt-line bg-tt-surface text-tt-ink-soft hover:border-tt-line-strong hover:bg-tt-surface-faint hover:text-tt-ink"}`}`}
      onClick={() => onSelectSection(section)}
      aria-current={activeSection === section ? "page" : undefined}
    >
      <span className="grid size-7 shrink-0 place-items-center " aria-hidden="true">{getSectionIcon(section)}</span>
      <span className="block text-[13px] font-bold tracking-[-0.01em]">{sectionLabels[section]}</span>
    </button>
  ));

  if (variant === "chips") {
    return (
      <nav className="flex gap-2 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" aria-label="화면 선택">
        {sectionButtons}
      </nav>
    );
  }

  const hasSettingsButton = onOpenSettings != null;
  const showDrawerBadge = Boolean(drawerBadge?.busy || drawerBadge?.ready);
  const toggleButton = panelContent != null && (
    <Tooltip.Provider delayDuration={260}>
      <Tooltip.Root>
        <Tooltip.Trigger asChild>
          <button
            ref={triggerRef}
            type="button"
            className="tt-press relative mb-2 ml-auto grid size-9 place-items-center rounded-[14px] bg-tt-surface text-tt-ink hover:bg-tt-surface-quiet focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tt-focus-ring"
            aria-label={drawerOpen ? "사이드 패널 닫기" : "사이드 패널 열기"}
            aria-expanded={drawerOpen}
            aria-controls="project-side-panel"
            onClick={() => saveDrawer(drawerWidth, !drawerOpen)}
          >
            {drawerOpen ? <PanelLeftClose size={17} aria-hidden="true" /> : <PanelLeftOpen size={17} aria-hidden="true" />}
            {showDrawerBadge && (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute right-1 top-1 flex size-2.5 items-center justify-center"
              >
                {drawerBadge?.busy && (
                  <span className="tt-rail-badge-ping absolute inline-flex size-full rounded-full bg-[#ef4444] opacity-75" />
                )}
                <span className="relative inline-flex size-2 rounded-full bg-[#ef4444] ring-2 ring-tt-surface" />
              </span>
            )}
          </button>
        </Tooltip.Trigger>
        <Tooltip.Portal>
          <Tooltip.Content side="right" sideOffset={8} className="radix-tooltip-content z-[80] rounded-lg border border-tt-line bg-tt-surface px-3 py-2 text-xs font-semibold text-tt-ink shadow-lg">
            AI 요청·에셋 열기/닫기
          </Tooltip.Content>
        </Tooltip.Portal>
      </Tooltip.Root>
    </Tooltip.Provider>
  );
  const rail = (
    <aside className={hasSettingsButton ? "relative flex h-full w-[116px] shrink-0 flex-col border-x border-tt-line bg-tt-surface px-2 pb-3 pt-2.5 shadow-[8px_0_28px_-14px_rgba(0,0,0,0.28)]" : "relative h-full w-[116px] shrink-0 border-x border-tt-line bg-tt-surface px-2 pb-3 pt-2.5 shadow-[8px_0_28px_-14px_rgba(0,0,0,0.28)]"}>
      <div className="relative">{toggleButton}<AiReadyCallout resultKey={drawerBadge?.resultKey} open={drawerOpen} onOpen={() => saveDrawer(drawerWidth, true)} /></div>
      <nav className={hasSettingsButton ? "relative grid flex-1 content-start gap-1" : "relative grid gap-1"} aria-label="화면 선택">
        <SelectionIndicator preset="calm" activeKey={localReview?.active ? "review" : activeSection} className="tt-section-indicator rounded-xl" />
        {visibleSections.map((section) => {
          const sectionActive = !localReview?.active && activeSection === section;
          return (
            <button
              key={section}
              type="button"
              data-indicator-active={sectionActive ? "" : undefined}
              aria-current={sectionActive ? "page" : undefined}
              onClick={() => onSelectSection(section)}
              className={`tt-editor-choice tt-press relative flex min-h-10 min-w-0 items-center overflow-hidden rounded-[14px] px-[9px] text-left text-[13px] hover:text-tt-ink ${sectionActive ? "font-extrabold text-tt-ink" : "font-semibold text-tt-ink-soft"}`}
            >
              <span className="whitespace-nowrap">{sectionLabels[section]}</span>
            </button>
          );
        })}
        {localReview ? (
          <button
            type="button"
            data-indicator-active={localReview.active ? "" : undefined}
            aria-current={localReview.active ? "page" : undefined}
            onClick={localReview.onSelect}
            className={`tt-editor-choice tt-press relative flex min-h-10 min-w-0 items-center justify-between gap-1 overflow-hidden rounded-[14px] px-[9px] text-left text-[13px] hover:text-tt-ink ${localReview.active ? "font-extrabold text-tt-ink" : "font-semibold text-tt-ink-soft"}`}
          >
            <span className="whitespace-nowrap">검토</span>
            <span
              aria-hidden="true"
              className="rounded border border-tt-line bg-tt-surface-faint px-1 py-0.5 text-[10px] font-bold leading-none tracking-tight text-tt-ink-soft"
            >
              LOCAL
            </span>
          </button>
        ) : null}
      </nav>
      {onOpenSettings && (
        <Tooltip.Provider delayDuration={260}>
          <Tooltip.Root>
            <Tooltip.Trigger asChild>
              <button
                type="button"
                className="tt-press mt-auto ml-auto grid size-10 place-items-center rounded-[14px] bg-tt-surface text-tt-ink hover:bg-tt-surface-quiet focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tt-focus-ring"
                aria-label="설정"
                onClick={onOpenSettings}
              >
                <Settings size={17} aria-hidden="true" />
              </button>
            </Tooltip.Trigger>
            <Tooltip.Portal>
              <Tooltip.Content side="right" sideOffset={8} className="radix-tooltip-content z-[80] rounded-lg border border-tt-line bg-tt-surface px-3 py-2 text-xs font-semibold text-tt-ink shadow-lg">
                설정
              </Tooltip.Content>
            </Tooltip.Portal>
          </Tooltip.Root>
        </Tooltip.Provider>
      )}
    </aside>
  );
  if (panelContent == null) return rail;
  return <div ref={railRef} className="relative h-full w-[116px]" onKeyDown={(event) => { if (drawerOpen && event.key === "Escape") { event.stopPropagation(); closeDrawer(); } }}>
    {rail}
    {/* Match the remaining viewport width from the 116px rail to avoid an uncovered right edge. */}
    {drawerOpen && <button type="button" className="tt-side-panel-dim" aria-label="편집 영역으로 돌아가기" onClick={closeDrawer} />}
    <motion.div id="project-side-panel" inert={!drawerOpen} data-open={drawerOpen} className="tt-side-panel" initial={false} animate={{ width: drawerOpen ? effectiveWidth : 0 }} transition={drawerDragging || reducedMotion ? spring.immediate : spring.drawer}>
      <div className="tt-side-panel-inner relative flex h-full flex-col overflow-hidden" style={{ width: effectiveWidth }}><div className="flex min-h-0 flex-1 flex-col overflow-y-auto overflow-x-hidden">{panelContent}</div></div>
      {drawerOpen && <div role="separator" aria-label="사이드 패널 너비" aria-orientation="vertical" aria-valuemin={280} aria-valuemax={drawerMax} aria-valuenow={effectiveWidth} aria-valuetext={`${effectiveWidth}픽셀`} tabIndex={0} className="tt-side-panel-resize" title="드래그하거나 방향키로 폭 조절" onKeyDown={(event) => { if (event.key === "ArrowLeft" || event.key === "ArrowRight") { event.preventDefault(); const step = event.shiftKey ? 48 : 16; saveDrawer(Math.max(280, Math.min(drawerMax, effectiveWidth + (event.key === "ArrowRight" ? step : -step))), true); } }} onPointerDown={(event) => { event.currentTarget.setPointerCapture(event.pointerId); setDrawerDragging(true); }} onPointerMove={(event) => { if (event.currentTarget.hasPointerCapture(event.pointerId)) { const left = event.currentTarget.parentElement?.getBoundingClientRect().left ?? 0; saveDrawer(Math.max(280, Math.min(drawerMax, Math.round(event.clientX - left))), true); } }} onPointerUp={() => setDrawerDragging(false)} onPointerCancel={() => setDrawerDragging(false)}><span aria-hidden="true" className="tt-side-panel-resize-grip" /></div>}
    </motion.div>
    </div>;
}

function panelContentAvailable(content: ReactNode, devPreview: boolean) { return content != null || devPreview; }

function getSectionIcon(section: ThemeSection) {
  if (section === "main") return <House className="h-4 w-4" strokeWidth={2.1} />;
  if (section === "tabs") return <Dock className="h-4 w-4" strokeWidth={2.1} />;
  if (section === "more") return <CircleEllipsis className="h-4 w-4" strokeWidth={2.1} />;
  if (section === "chatroom") return <MessageSquare className="h-4 w-4" strokeWidth={2.1} />;
  if (section === "passcode") return <LockKeyhole className="h-4 w-4" strokeWidth={2.1} />;
  return <AppWindow className="h-4 w-4" strokeWidth={2.1} />;
}
