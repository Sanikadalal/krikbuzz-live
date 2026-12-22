'use client';
import type { ReactNode } from 'react';
import { useLive } from '@/lib/live';

/** Loading and error states shared by every match screen. */
export default function Gate({ children }: { children: ReactNode }) {
  const { loaded, failed, score, reload } = useLive();
  if (!loaded) {
    return (
      <div className="screen-pad" role="status" aria-label="Loading the match">
        <div className="skel" style={{ height: 120, marginBottom: 14 }} />
        <div className="skel" style={{ height: 200, marginBottom: 14 }} />
        <div className="skel" style={{ height: 88 }} />
      </div>
    );
  }
  if (failed || !score) {
    return (
      <section className="state" role="alert" style={{ marginTop: 60 }}>
        <h2>Score won’t load</h2>
        <p>We couldn’t reach the match. Check your connection and try again.</p>
        <button className="btn btn-navy" onClick={reload}>Try now</button>
      </section>
    );
  }
  return <>{children}</>;
}
