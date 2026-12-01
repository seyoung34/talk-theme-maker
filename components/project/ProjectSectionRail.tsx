"use client";

import { useEffect, useState, type ReactNode } from "react";
import { AppWindow, Dock, House, LockKeyhole, MessageSquare, CircleEllipsis, PanelLeftClose, PanelLeftOpen } from "lucide-react";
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
}: {
  activeSection: ThemeSection;
  slots: ThemeAssetSlot[];
  onSelectSection: (section: ThemeSection) => void;
  variant?: "full" | "chips";
  drawerContent?: ReactNode;
}) {
  const [width, setWidth] = useState(170);
  const [collapsed, setCollapsed] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [drawerWidth, setDrawerWidth] = useState(280);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerDragging, setDrawerDragging] = useState(false);
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("tt-section-rail") ?? "null");
      if (Number.isFinite(saved?.width)) setWidth(Math.max(120, Math.min(240, saved.width)));
      if (typeof saved?.collapsed === "boolean") setCollapsed(saved.collapsed);
    } catch { /* Storage can be unavailable. */ }
  }, []);
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("tt-side-panel") ?? "null");
      if (Number.isFinite(saved?.width)) setDrawerWidth(Math.max(200, Math.min(400, saved.width)));
      if (typeof saved?.open === "boolean") setDrawerOpen(saved.open);
    } catch { /* Storage can be unavailable. */ }
  }, []);
  const saveDrawer = (nextWidth: number, open: boolean) => {
    setDrawerWidth(nextWidth);
    setDrawerOpen(open);
    try { localStorage.setItem("tt-side-panel", JSON.stringify({ width: nextWidth, open })); } catch { /* Keep the controls usable. */ }
  };
  const save = (nextWidth: number, nextCollapsed: boolean) => {
    setWidth(nextWidth);
    setCollapsed(nextCollapsed);
    try { localStorage.setItem("tt-section-rail", JSON.stringify({ width: nextWidth, collapsed: nextCollapsed })); } catch { /* Keep the controls usable. */ }
  };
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

  const rail = (
    <aside className="relative h-full shrink-0" style={{ width: collapsed ? 56 : width, transition: dragging ? "none" : undefined }}>
      <button type="button" className="tt-press m-2 grid size-9 place-items-center rounded-xl text-tt-ink-soft hover:bg-tt-surface-quiet" aria-label={collapsed ? "섹션 레일 펼치기" : "섹션 레일 접기"} aria-expanded={!collapsed} onClick={() => save(width, !collapsed)}>
        {collapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
      </button>
      {drawerContent != null && <button type="button" className="tt-press m-2 grid size-9 place-items-center rounded-xl text-tt-ink-soft hover:bg-tt-surface-quiet" aria-label={drawerOpen ? "사이드 패널 닫기" : "사이드 패널 열기"} aria-expanded={drawerOpen} aria-controls="project-side-panel" onClick={() => saveDrawer(drawerWidth, !drawerOpen)}><PanelLeftOpen size={18} aria-hidden="true" /></button>}
      <nav className="relative grid gap-1" aria-label="화면 선택">
        <SelectionIndicator activeKey={activeSection} className="rounded-xl bg-tt-surface-quiet" />
        {visibleSections.map((section) => <button key={section} type="button" data-indicator-active={activeSection === section ? "" : undefined} aria-current={activeSection === section ? "page" : undefined} aria-label={collapsed ? sectionLabels[section] : undefined} title={collapsed ? sectionLabels[section] : undefined} onClick={() => onSelectSection(section)} className="relative flex min-h-12 min-w-0 items-center gap-2.5 overflow-hidden rounded-xl px-3 text-left text-[13px] font-bold text-tt-ink-soft hover:text-tt-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tt-focus-ring">
          <span className="grid size-7 shrink-0 place-items-center" aria-hidden="true">{getSectionIcon(section)}</span><span aria-hidden={collapsed} className={`whitespace-nowrap transition-opacity duration-100 ${collapsed ? "opacity-0" : "opacity-100"}`}>{sectionLabels[section]}</span>
        </button>)}
      </nav>
      {!collapsed && <div role="separator" aria-label="섹션 레일 너비" aria-orientation="vertical" aria-valuemin={120} aria-valuemax={240} aria-valuenow={width} tabIndex={0} className="absolute inset-y-0 right-0 w-2 cursor-col-resize rounded hover:bg-tt-line focus-visible:outline-2 focus-visible:outline-tt-focus-ring" onDoubleClick={() => save(170, false)} onKeyDown={(event) => { if (event.key === "ArrowLeft" || event.key === "ArrowRight") { event.preventDefault(); save(Math.max(120, Math.min(240, width + (event.key === "ArrowRight" ? 10 : -10))), false); } if (event.key === "Home") { event.preventDefault(); save(170, false); } }} onPointerDown={(event) => { event.currentTarget.setPointerCapture(event.pointerId); setDragging(true); }} onPointerMove={(event) => { if (event.currentTarget.hasPointerCapture(event.pointerId)) { const left = event.currentTarget.parentElement?.getBoundingClientRect().left ?? 0; save(Math.max(120, Math.min(240, Math.round(event.clientX - left))), false); } }} onPointerUp={() => setDragging(false)} onPointerCancel={() => setDragging(false)} />}
    </aside>
  );
  if (drawerContent == null) return rail;
  return <div className="flex h-full min-w-0">
    {rail}
    <div id="project-side-panel" inert={!drawerOpen} className="tt-side-panel" style={{ width: drawerOpen ? drawerWidth : 0, transition: drawerDragging ? "none" : undefined }}>
      <div className="relative h-full overflow-auto" style={{ width: drawerWidth }}>{drawerContent}
        {drawerOpen && <div role="separator" aria-label="사이드 패널 너비" aria-orientation="vertical" aria-valuemin={200} aria-valuemax={400} aria-valuenow={drawerWidth} tabIndex={0} className="absolute inset-y-0 right-0 w-2 cursor-col-resize hover:bg-tt-line focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-tt-focus-ring" onKeyDown={(event) => { if (event.key === "ArrowLeft" || event.key === "ArrowRight") { event.preventDefault(); saveDrawer(Math.max(200, Math.min(400, drawerWidth + (event.key === "ArrowRight" ? 10 : -10))), true); } }} onPointerDown={(event) => { event.currentTarget.setPointerCapture(event.pointerId); setDrawerDragging(true); }} onPointerMove={(event) => { if (event.currentTarget.hasPointerCapture(event.pointerId)) { const left = event.currentTarget.parentElement?.getBoundingClientRect().left ?? 0; saveDrawer(Math.max(200, Math.min(400, Math.round(event.clientX - left))), true); } }} onPointerUp={() => setDrawerDragging(false)} onPointerCancel={() => setDrawerDragging(false)} />}
      </div>
    </div>
    </div>;
}

function getSectionIcon(section: ThemeSection) {
  if (section === "main") return <House className="h-4 w-4" strokeWidth={2.1} />;
  if (section === "tabs") return <Dock className="h-4 w-4" strokeWidth={2.1} />;
  if (section === "more") return <CircleEllipsis className="h-4 w-4" strokeWidth={2.1} />;
  if (section === "chatroom") return <MessageSquare className="h-4 w-4" strokeWidth={2.1} />;
  if (section === "passcode") return <LockKeyhole className="h-4 w-4" strokeWidth={2.1} />;
  return <AppWindow className="h-4 w-4" strokeWidth={2.1} />;
}
