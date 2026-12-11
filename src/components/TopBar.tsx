import { Check, Download } from 'lucide-react';
import type { StudioView } from '../types/ferriteStudio';

interface TopBarProps {
  activeView: StudioView;
  onSelectView: (view: StudioView) => void;
  onDownloadBundle: () => void;
  canDownload: boolean;
  exportSuccessLabel: string | null;
}

const NAV_ITEMS: Array<{ id: StudioView; label: string }> = [
  { id: 'simulator', label: 'Simulator' },
  { id: 'workbench', label: 'Code Workbench' },
  { id: 'specs', label: 'Specs & CI' },
];

export function TopBar({
  activeView,
  onSelectView,
  onDownloadBundle,
  canDownload,
  exportSuccessLabel,
}: TopBarProps) {
  const downloadTitle = canDownload
    ? 'Export ferrite-asm-project.zip (standalone ARM64 NEON assembly APK, archive root)'
    : 'Fix configuration validation errors before exporting';

  return (
    <header className="sticky top-0 z-30 flex items-center justify-between gap-8 border-b border-[#1E1E2B] bg-black/95 px-6 py-3.5 backdrop-blur-sm">
      {/* Zone 1: Single-element Brand Wordmark */}
      <button
        type="button"
        onClick={() => onSelectView('simulator')}
        className="font-display text-base font-bold tracking-tight text-[#F4F4F8] whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#818CF8]"
      >
        Ferrite ASM Studio
      </button>

      {/* Zone 2: Clean single-line text navigation links */}
      <nav aria-label="Primary" className="flex items-center gap-7">
        {NAV_ITEMS.map((item) => {
          const active = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectView(item.id)}
              className={`relative py-1 text-sm font-medium transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#818CF8] ${
                active ? 'text-[#F4F4F8]' : 'text-[#9494A8] hover:text-[#F4F4F8]'
              }`}
            >
              {item.label}
              {active && (
                <span
                  aria-hidden="true"
                  className="absolute right-0 -bottom-[15px] left-0 h-[2px] bg-[#818CF8]"
                />
              )}
            </button>
          );
        })}
      </nav>

      {/* Zone 3: Single primary action */}
      <div className="shrink-0">
        <button
          type="button"
          onClick={onDownloadBundle}
          disabled={!canDownload}
          title={downloadTitle}
          className="inline-flex items-center gap-2 rounded-lg bg-[#818CF8] px-4 py-2 text-xs font-semibold text-[#090912] transition-colors duration-150 hover:bg-[#6366F1] disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#818CF8]"
        >
          {exportSuccessLabel ? (
            <>
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{exportSuccessLabel}</span>
            </>
          ) : (
            <>
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Download ASM Bundle</span>
            </>
          )}
        </button>
      </div>
    </header>
  );
}
