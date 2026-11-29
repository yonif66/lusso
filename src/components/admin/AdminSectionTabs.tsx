import type { AdminModuleKey } from '../../types/patisserie';
import type { AdminSectionDefinition } from './adminNavigation';

export function AdminSectionTabs({
  section,
  activeModule,
  allowedModules,
  onSelectTab,
}: {
  section: AdminSectionDefinition;
  activeModule: AdminModuleKey;
  allowedModules: AdminModuleKey[];
  onSelectTab: (mod: AdminModuleKey) => void;
}) {
  const visibleTabs = section.tabs.filter((tab) => allowedModules.includes(tab.key));
  if (!section.isConsolidated || visibleTabs.length === 0) {
    return null;
  }

  const activeTab = visibleTabs.find((t) => t.key === activeModule) || visibleTabs[0];

  return (
    <div className="mb-6 border border-espresso/12 bg-white">
      <div className="flex flex-wrap items-baseline justify-between gap-2 px-5 pt-4 pb-3">
        <div className="min-w-0">
          <h2 className="font-display text-xl font-normal uppercase tracking-[0.06em] text-espresso">
            {section.title}
          </h2>
          <p className="mt-0.5 text-xs text-espresso-soft">
            {activeTab?.description || section.subtitle}
          </p>
        </div>
      </div>

      <div
        role="tablist"
        aria-label={`${section.label} sections`}
        className="flex flex-wrap items-center gap-1 border-t border-espresso/10 px-3 pt-1"
      >
        {visibleTabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = tab.key === activeModule;
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => onSelectTab(tab.key)}
              className={`lusso-tap relative inline-flex min-h-[42px] items-center gap-2 border-b-2 px-3.5 py-2.5 text-xs uppercase tracking-[0.12em] whitespace-nowrap transition-colors ${
                isActive
                  ? 'border-crimson font-medium text-espresso'
                  : 'border-transparent text-espresso-soft hover:border-espresso/30 hover:text-espresso'
              }`}
            >
              <Icon
                className={`h-3.5 w-3.5 shrink-0 ${isActive ? 'text-crimson' : 'text-espresso-soft'}`}
                aria-hidden="true"
              />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
