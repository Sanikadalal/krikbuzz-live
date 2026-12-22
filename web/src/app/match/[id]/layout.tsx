'use client';
import { useParams, usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import CatchUp from '@/components/CatchUp';
import TabBar from '@/components/TabBar';
import { LiveProvider, useLive } from '@/lib/live';

function Shell({ children }: { children: ReactNode }) {
  const { matchId, connection, retryIn, retryNow, catchUp, dismissCatchUp, score } = useLive();
  const path = usePathname();
  const wicket = path.endsWith('/wicket');
  return (
    <>
      {connection === 'reconnecting' && (
        <div className="banner" role="status">
          <span>Reconnecting{retryIn > 0 ? `, trying again in ${retryIn}s` : '…'}</span>
          <button onClick={retryNow}>Try now</button>
        </div>
      )}
      {children}
      {!wicket && <TabBar matchId={matchId} />}
      {catchUp && <CatchUp data={catchUp} now={score} onClose={dismissCatchUp} />}
    </>
  );
}

export default function MatchLayout({ children }: { children: ReactNode }) {
  const { id } = useParams<{ id: string }>();
  return (
    <LiveProvider matchId={id}>
      <Shell>{children}</Shell>
    </LiveProvider>
  );
}
