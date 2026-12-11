export type Tab = 'portefeuille' | 'recommandations' | 'historique';

const ICONS: Record<Tab, string> = {
  portefeuille: 'M3 7h18v12H3zM3 7l2-3h14l2 3M16 13h2',
  recommandations: 'M3 17l6-6 4 4 8-8M15 7h6v6',
  historique: 'M12 7v5l3 2M3 12a9 9 0 1 0 3-6.7M3 4v4h4',
};
const LABELS: Record<Tab, string> = {
  portefeuille: 'Portefeuille',
  recommandations: 'Recommandations',
  historique: 'Historique',
};

export function BottomNav({ tab, onChange }: { tab: Tab; onChange: (t: Tab) => void }) {
  return (
    <nav className="bottom-nav" aria-label="Menu principal">
      {(Object.keys(LABELS) as Tab[]).map((t) => (
        <button key={t} className={tab === t ? 'on' : ''} aria-current={tab === t ? 'page' : undefined} onClick={() => onChange(t)}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d={ICONS[t]} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span>{LABELS[t]}</span>
        </button>
      ))}
    </nav>
  );
}
