import type { ThemePlatform } from "@/lib/theme/types";

/** Controlled by the editor so changing the selection can first preserve its draft. */
export function PlatformToggle({ platform, disabled = false, onChange }: {
  platform: ThemePlatform;
  disabled?: boolean;
  onChange: (platform: ThemePlatform) => void;
}) {
  return (
    <div role="group" aria-label="편집 플랫폼" className="inline-flex rounded-full border border-slate-200 bg-white p-1 shadow-sm">
      {(["ios", "android"] as const).map((item) => (
        <button
          key={item}
          type="button"
          aria-pressed={platform === item}
          disabled={disabled}
          onClick={() => { if (platform !== item) onChange(item); }}
          className={`min-h-10 rounded-full px-4 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-700 disabled:opacity-50 ${platform === item ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100"}`}
        >
          {item === "ios" ? "iOS" : "Android"}
        </button>
      ))}
    </div>
  );
}
