import { SelectionIndicator } from "@/components/common/SelectionIndicator";
export type GalleryTab = "ai" | "theme" | "personal";
export function parseGalleryTab(value: string | null): GalleryTab {
  if (value === null || value === "ai") return "ai";
  return value === "personal" || value === "mine" ? "personal" : "theme";
}
export function GalleryTabs({ active, ai, onChange }: { active: GalleryTab; ai: boolean; onChange: (tab: GalleryTab, method: "click" | "keyboard") => void }) {
  const tabs = ([ ["theme", "테마 템플릿"], ["ai", "AI 테마 생성"], ["personal", "내 템플릿"] ] as const).filter(([id]) => id !== "ai" || ai);
  return <div role="tablist" aria-label="템플릿 종류" className={`relative grid gap-1 rounded-tt-control bg-tt-surface-quiet p-1 sm:flex sm:gap-2 sm:rounded-none sm:bg-transparent sm:p-0 ${tabs.length === 3 ? "grid-cols-3" : "grid-cols-2"}`}>
    <SelectionIndicator preset="tab" activeKey={active} className="rounded-lg bg-tt-surface sm:rounded-none sm:border-b-2 sm:border-tt-ink sm:bg-transparent" />
    {tabs.map(([id, label], index) => <button key={id} id={`template-tab-${id}`} role="tab" type="button" data-indicator-active={active === id ? "" : undefined} aria-selected={active === id} aria-controls={`template-panel-${id}`} tabIndex={active === id ? 0 : -1} onClick={(event) => onChange(id, event.detail === 0 ? "keyboard" : "click")} onKeyDown={(event) => {
      if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
      event.preventDefault();
      const next = tabs[event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1 : (index + (event.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length][0];
      onChange(next, "keyboard"); document.getElementById(`template-tab-${next}`)?.focus();
    }} className={`relative min-h-11 rounded-lg whitespace-nowrap px-1 text-sm sm:px-3 sm:text-base focus-visible:outline-2 focus-visible:outline-[var(--tt-focus-ring)] ${active === id ? "font-bold text-tt-ink" : "font-semibold text-tt-ink-muted"}`}>{label}</button>)}
  </div>;
}
