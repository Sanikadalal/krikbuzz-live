'use client';
import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import Gate from '@/components/Gate';
import { useAuth } from '@/lib/auth';
import { useLive } from '@/lib/live';

export default function Leaderboard() {
  return <Gate><LeaderboardScreen /></Gate>;
}

const ord = ['1st', '2nd', '3rd'];

function LeaderboardScreen() {
  const { leaderboard, matchId, score } = useLive();
  const { user } = useAuth();
  // Rank movement is shown against the board as it stood when the previous over settled.
  const prev = useRef<Map<number, number>>(new Map());
  const [moves, setMoves] = useState<Map<number, string>>(new Map());
  useEffect(() => {
    const next = new Map<number, string>();
    leaderboard.forEach((l) => {
      const was = prev.current.get(l.userId);
      next.set(l.userId, was === undefined || was === l.rank ? 'same' : was > l.rank ? `up ${was - l.rank}` : `down ${l.rank - was}`);
    });
    setMoves(next);
    const t = setTimeout(() => { prev.current = new Map(leaderboard.map((l) => [l.userId, l.rank])); }, 0);
    return () => clearTimeout(t);
  }, [leaderboard]);

  const top = leaderboard.slice(0, 3);
  const order = [top[1], top[0], top[2]]; // podium: 2nd, 1st, 3rd
  const heights = [150, 196, 118];
  const rest = leaderboard.slice(3);
  const mine = user ? leaderboard.find((l) => l.userId === user.id) : undefined;

  return (
    <main className="screen" style={{ overflow: 'hidden', height: '100dvh', paddingBottom: 0 }}>
      <Image className="lb-bg" src="/img/ground.webp" alt="" width={510} height={628} />
      <div className="lb-veil" />
      <header className="lb-head">
        <Link href={`/match/${matchId}/predict`} aria-label="Back to Predict" className="icon-btn dark-pill"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 5 L8 12 L15 19" /></svg></Link>
        <h1 className="h-page">Leaderboard</h1>
      </header>

      {leaderboard.length === 0 ? (
        <section className="state" style={{ position: 'absolute', left: 0, right: 0, top: 120 }}>
          <h2>No calls scored yet</h2>
          <p>Lock in a call on the Predict tab. Points land when the over ends.</p>
          <Link href={`/match/${matchId}/predict`} className="btn btn-orange">Call the next over</Link>
        </section>
      ) : (
        <div className="podium">
          {order.map((p, i) => p ? (
            <div key={p.userId}>
              <span aria-hidden="true" className="avatar" style={{ width: i === 1 ? 66 : 56, height: i === 1 ? 66 : 56 }}>{p.name[0]?.toUpperCase()}</span>
              <strong className="nm">{p.name}</strong>
              <div className={`step${i === 1 ? ' first' : ''}`} style={{ height: heights[i] }}>
                <b style={{ fontSize: i === 1 ? 42 : i === 0 ? 34 : 30 }}>{p.points}</b>
                <span>{ord[p.rank - 1] ?? `${p.rank}th`}</span>
              </div>
            </div>
          ) : <div key={i} />)}
        </div>
      )}

      {leaderboard.length > 0 && (
        <section className="lb-list" aria-label="Leaderboard">
          <div className="head"><span>After over {Math.max(0, (score?.overNo ?? 1) - 1)}</span><span>Points</span></div>
          <ol start={4} style={{ padding: 0, margin: 0, paddingBottom: 130 }}>
            {rest.map((l) => {
              const me = user?.id === l.userId;
              return (
                <li key={l.userId} className={`lb-row${me ? ' me' : ''}`}>
                  <span className="rk">{l.rank}</span>
                  <strong className="nm">{me ? 'You' : l.name}</strong>
                  <span className="mv">{moves.get(l.userId) ?? 'same'}</span>
                  <strong className="pt">{l.points}</strong>
                </li>
              );
            })}
            {rest.length === 0 && <li className="lb-row"><span /><span className="mv">Only the podium so far.</span></li>}
          </ol>
          {mine && mine.rank <= 3 && <p className="sr-only">You are {ord[mine.rank - 1]} with {mine.points} points.</p>}
        </section>
      )}
    </main>
  );
}
