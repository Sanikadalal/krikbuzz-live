'use client';
import Image from 'next/image';
import Ball from './Ball';
import type { CatchUp as CatchUpData } from '@/lib/live';
import type { Scoreboard } from '@/lib/types';

/** Shown after a reconnect: exactly the balls the server replayed, oldest first, then "Skip to live". */
export default function CatchUp({ data, now, onClose }: { data: CatchUpData; now: Scoreboard | null; onClose: () => void }) {
  const n = data.balls.length;
  const first = data.balls[0];
  const last = data.balls[n - 1];
  const before = data.before;
  const shown = data.balls.slice(-8);
  return (
    <div className="catchup" role="dialog" aria-modal="true" aria-labelledby="catchup-title">
      <div className="catchup-in">
        <Image className="ball-bg" src="/img/ball.webp" alt="" width={290} height={290} />
        <span className="online-chip">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12.500 L10 17 L19 7" /></svg>
          Back online
        </span>
        <h1 id="catchup-title">You missed<br />{n} {n === 1 ? 'ball' : 'balls'}</h1>
        <div className="delta glass glass-90">
          <div>
            <div className="l">You left at {before ? before.overs : first?.at}</div>
            <div className="v tabular">{before ? `${before.runs}/${before.wickets}` : '–'}</div>
          </div>
          <svg width="40" height="24" viewBox="0 0 40 24" fill="none" stroke="#E2540A" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 12 h33 M28 5 L36 12 L28 19" /></svg>
          <div style={{ textAlign: 'right' }}>
            <div className="l">Now {now ? now.overs : last?.at}</div>
            <div className="v tabular" style={{ fontWeight: 700 }}>{now ? `${now.runs}/${now.wickets}` : '–'}</div>
          </div>
        </div>
        {n > shown.length && <p style={{ margin: '14px 6px 0', color: 'var(--quiet-sky)' }}>Showing the last {shown.length} of {n}.</p>}
        <ol className="replay">
          {shown.map((b) => (
            <li key={b.seq} className={b.v === '4' || b.v === '6' || b.v === 'W' ? 'hl' : ''}>
              <Ball v={b.v} size={44} />
              <span><strong>{b.at}</strong> {b.commentary}</span>
            </li>
          ))}
        </ol>
      </div>
      <div className="catchup-actions"><button className="btn btn-orange" onClick={onClose} autoFocus>Skip to live</button></div>
    </div>
  );
}
