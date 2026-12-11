export type WorkspaceTab = 'schema' | 'quality' | 'objectives' | 'statistics' | 'business';

interface TopBarProps {
  activeTab: WorkspaceTab;
  onSelectTab: (tab: WorkspaceTab) => void;
  hasDataset: boolean;
  onUploadClick: () => void;
  onResetToUpload: () => void;
}

const NAV_ITEMS: { id: WorkspaceTab; label: string }[] = [
  { id: 'schema', label: 'Schema' },
  { id: 'quality', label: 'Quality & Prep' },
  { id: 'objectives', label: 'Algorithms' },
  { id: 'statistics', label: 'Statistics' },
  { id: 'business', label: 'Business Impact' },
];

export function TopBar({
  activeTab,
  onSelectTab,
  hasDataset,
  onUploadClick,
  onResetToUpload,
}: TopBarProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-sm">
      <div className="mx-auto flex h-16 max-w-[1360px] items-center justify-between gap-8 px-6">
        <button
          type="button"
          onClick={onResetToUpload}
          className="text-left text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 rounded-sm"
        >
          StrataML
        </button>

        <nav
          aria-label="Workspace sections"
          className="hidden md:flex items-center gap-7"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = hasDataset && activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                disabled={!hasDataset}
                onClick={() => onSelectTab(item.id)}
                className={`relative py-5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                  !hasDataset
                    ? 'cursor-not-allowed text-slate-300'
                    : isActive
                      ? 'text-slate-900'
                      : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                {item.label}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 bottom-0 h-0.5 bg-blue-700"
                  />
                )}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={onUploadClick}
            className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-800 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
          >
            {hasDataset ? 'Upload New File' : 'Upload Dataset'}
          </button>
        </div>
      </div>
    </header>
  );
}
