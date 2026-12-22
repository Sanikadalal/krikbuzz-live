'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

const TABS = [
  { key: 'live', label: 'Live', href: '', d: 'M12 3 a9 9 0 1 0 0 18 a9 9 0 1 0 0 -18 M9.5 3.500 C12 9 12 15 9.5 20.500 M14 3.500 C16.500 9 16.500 15 14 20.500' },
  { key: 'card', label: 'Card', href: '/card', d: 'M6 4 h12 a2 2 0 0 1 2 2 v12 a2 2 0 0 1 -2 2 h-12 a2 2 0 0 1 -2 -2 v-12 a2 2 0 0 1 2 -2 Z M4 10 h16 M10 10 v10' },
  { key: 'predict', label: 'Predict', href: '/predict', d: 'M6 8 v13 M12 8 v13 M18 8 v13 M5 4 h6 M13 4 h6' },
  { key: 'chat', label: 'Chat', href: '/chat', d: 'M7 4 h10 a4 4 0 0 1 4 4 v5 a4 4 0 0 1 -4 4 h-5 l-5 4 v-4 a4 4 0 0 1 -4 -4 v-5 a4 4 0 0 1 4 -4 Z' },
  { key: 'ask', label: 'Ask', href: '/ask', d: 'M11 4 a7 7 0 1 0 0 14 a7 7 0 1 0 0 -14 M16.500 16.500 L21 21 M9 9.500 a2 2 0 1 1 2 2 v1 M11 14.700 v0.1' },
];

export default function TabBar({ matchId }: { matchId: string }) {
  const path = usePathname();
  const base = `/match/${matchId}`;
  const rest = path.startsWith(base) ? path.slice(base.length) : '';
  const active = (href: string) => (href === '' ? rest === '' : href === '/predict' ? rest.startsWith('/predict') || rest.startsWith('/leaderboard') : rest.startsWith(href));
  return (
    <div className="tabbar">
      <nav aria-label="Match" className="tabbar-nav">
        {TABS.map((t) => {
          const on = active(t.href);
          return (
            <Link key={t.key} href={base + t.href} aria-current={on ? 'page' : undefined} aria-label={t.label} className={`tab${on ? ' tab-on' : ''}`}>
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={t.d} /></svg>
              {on && <span>{t.label}</span>}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
