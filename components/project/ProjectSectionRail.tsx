import { AppWindow, Dock, House, LockKeyhole, MessageSquare, CircleEllipsis } from "lucide-react";
import { SelectionIndicator } from "@/components/common/SelectionIndicator";
import { isSlotVisibleInSection, sectionLabels, sectionOrder } from "@/components/project/projectModel";
import type { ThemeAssetSlot } from "@/lib/theme/templates";
import type { ThemeSection } from "@/lib/theme/types";

export function ProjectSectionRail({
  activeSection,
  slots,
  onSelectSection,
  variant = "full",
}: {
  activeSection: ThemeSection;
  slots: ThemeAssetSlot[];
  onSelectSection: (section: ThemeSection) => void;
  variant?: "full" | "chips";
}) {
  const visibleSections = sectionOrder.filter((section) => slots.some((slot) => isSlotVisibleInSection(slot, section)));

  const sizingClass = variant === "chips" ? "min-h-10 shrink-0 gap-2 px-3 py-2 whitespace-nowrap" : "min-h-12 min-w-[116px] gap-2.5 px-3 py-2.5 lg:min-w-0";
  const sectionButtons = visibleSections.map((section) => (
    <button
      key={section}
      type="button"
      data-indicator-active={variant === "full" && activeSection === section ? "" : undefined}
      className={`flex items-center rounded-xl border text-left ${sizingClass} ${variant === "chips" ? `transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tt-focus-ring ${activeSection === section ? "border-tt-line-strong bg-tt-surface-quiet text-tt-ink shadow-none" : "border-tt-line bg-tt-surface-faint text-tt-ink-soft hover:border-tt-line-strong hover:bg-tt-surface hover:text-tt-ink"}` : `relative z-10 tt-press transition-colors duration-[var(--tt-duration-panel)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tt-focus-ring ${activeSection === section ? "border-tt-line-strong bg-transparent text-tt-ink" : "border-tt-line bg-transparent text-tt-ink-soft hover:border-tt-line-strong hover:bg-tt-surface-faint hover:text-tt-ink"}`}`}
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

  return (
    <aside className="grid h-full min-h-0 w-full shrink-0 content-start gap-3 rounded-tt-panel border border-tt-line bg-tt-surface p-3 shadow-tt-panel  lg:w-[170px]">
      <div className="rounded-xl border border-tt-line bg-tt-surface-faint px-3 py-3">
        <span className="block text-[10px] font-bold uppercase tracking-[0.12em] text-tt-ink-soft">화면 탐색</span>
        <strong className="mt-1 block text-[13px] font-bold leading-snug text-tt-ink">편집할 화면을 선택하세요</strong>
        <span className="mt-1 block text-[11px] font-medium leading-relaxed text-tt-ink-muted">미리보기와 설정이 열립니다.</span>
      </div>

      <nav className="tt-selection-group relative flex gap-2 overflow-x-auto pb-1 [scrollbar-width:thin] lg:grid lg:overflow-visible lg:pb-0" aria-label="화면 선택">
        <SelectionIndicator activeKey={activeSection} className="rounded-xl bg-tt-surface-quiet" />
        {sectionButtons}
      </nav>
    </aside>
  );
}

function getSectionIcon(section: ThemeSection) {
  if (section === "main") return <House className="h-4 w-4" strokeWidth={2.1} />;
  if (section === "tabs") return <Dock className="h-4 w-4" strokeWidth={2.1} />;
  if (section === "more") return <CircleEllipsis className="h-4 w-4" strokeWidth={2.1} />;
  if (section === "chatroom") return <MessageSquare className="h-4 w-4" strokeWidth={2.1} />;
  if (section === "passcode") return <LockKeyhole className="h-4 w-4" strokeWidth={2.1} />;
  return <AppWindow className="h-4 w-4" strokeWidth={2.1} />;
}
