import type { ReactNode } from 'react';
import MatchShell from '@/components/MatchShell';

// Every screen is client rendered from the socket, so the match pages are prebuilt. Switching tabs
// then needs no server round trip. Ids not listed here still render on demand.
export function generateStaticParams() {
  return ['demo', 'fixture-0', 'fixture-1'].map((id) => ({ id }));
}

export default function MatchLayout({ children }: { children: ReactNode }) {
  return <MatchShell>{children}</MatchShell>;
}
