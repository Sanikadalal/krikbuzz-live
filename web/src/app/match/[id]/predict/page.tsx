'use client';
import Image from 'next/image';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import Ball from '@/components/Ball';
import Gate from '@/components/Gate';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useLive } from '@/lib/live';

const BUCKETS = ['0-5', '6-10', '11+'] as const;
const LABEL: Record<string, string> = { '0-5': '0–5', '6-10': '6–10', '11+': '11+' };
interface Mine { game: number; innings: number; over: number; bucket: string; points: number | null; actual: number | null; settled_at: string | null }
interface Open { game: number; innings: number; over: number }

export default function Predict() {
  return <Gate><PredictScreen /></Gate>;
}

function PredictScreen() {
  const { score, matchId, leaderboard } = useLive();
  const { token, user } = useAuth();
  const [pick, setPick] = useState(1);
  const [mine, setMine] = useState<Mine[]>([]);
  const [open, setOpen] = useState<Open | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);

  const load = useCallback(async () => {
    if (!token) return;
    const r = await api<{ predictions: Mine[]; open: Open | null }>(`/matches/${matchId}/predictions/mine`, { token });
    if (r.ok) { setMine(r.data.predictions); setOpen(r.data.open); }
    setReady(true);
  }, [token, matchId]);
  // Reload when the score moves so settled calls turn into points without a refresh.
  useEffect(() => { void load(); }, [load, score?.lastSeq, score?.predictOver]);

  const board = score!;
  const call = useMemo(() => open ? mine.find((m) => m.game === open.game && m.innings === open.innings && m.over === open.over) : undefined, [mine, open]);
  const locked = !!call;
  const chosen = locked ? BUCKETS.indexOf(call!.bucket as (typeof BUCKETS)[number]) : pick;
  const rank = user ? leaderboard.find((l) => l.userId === user.id) : null;
  const strip = [...board.thisOver, ...Array.from({ length: board.ballsLeftInOver }, () => 'next')];
  const overNo = open?.over ?? board.predictOver;

  async function lock() {
    if (!token || !open) return;
    setBusy(true);
    setError(null);
    const r = await api<{ message?: string; error?: string }>(`/matches/${matchId}/predictions`, { token, body: { innings: open.innings, over: open.over, bucket: BUCKETS[pick] } });
    setBusy(false);
    if (!r.ok && r.data.error !== 'already_predicted') setError(r.status === 0 ? 'We can’t reach the server. Try again.' : r.data.message ?? 'That call did not go through.');
    await load();
  }

  // Until the fan's own data arrives, trust the scoreboard instead of flashing "no call open".
  const tooLate = ready ? !open || overNo === null : board.predictOver === null;
  return (
    <main className="screen">
      <div className="pred-top">
        <Image className="bg" src="/img/ground.webp" alt="" width={580} height={714} />
        <div className="veil" />
        <Image className="stumps" src="/img/stumps.webp" alt="Ball crashing into the stumps, bails flying" width={214} height={329} />
        <div className="fade" />
        {user && <Link href={`/match/${matchId}/leaderboard`} className="rank chip-link dark-pill">{rank ? `${ordinal(rank.rank)}, ${rank.points} pts` : 'Leaderboard'}<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#FFA04D" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 5 L16 12 L9 19" /></svg></Link>}
        <h1>{tooLate ? 'No call open' : `How many runs in over ${overNo}?`}</h1>
      </div>

      {!user ? (
        <section className="state" style={{ marginTop: 6 }}>
          <h2>Sign in to call an over</h2>
          <p>You can watch without an account. Calls and points need one.</p>
          <Link href="/" className="btn btn-orange">Sign in</Link>
        </section>
      ) : tooLate ? (
        <section className="state" style={{ marginTop: 6 }}><h2>Innings break</h2><p>Calls open again with the next over.</p></section>
      ) : (
        <>
          <div role="group" aria-label={`Runs in over ${overNo}`} className="stumps-row">
            {BUCKETS.map((b, k) => {
              const near = Math.abs(k - chosen) === 1;
              return (
                <button key={b} type="button" className="stump" aria-pressed={k === chosen} disabled={locked} onClick={() => setPick(k)}>
                  <b>{LABEL[b]}</b><span>{k === chosen ? '10 points' : near ? '3 points' : '0 points'}</span>
                </button>
              );
            })}
          </div>
          <div className="lock-area" aria-live="polite">
            <button type="button" className="btn" disabled={locked || busy || !ready} onClick={lock} style={{ background: locked ? 'var(--line)' : 'var(--navy)', color: locked ? 'var(--navy)' : '#fff' }}>
              {locked ? `Locked in: ${LABEL[call!.bucket]} runs` : busy ? 'Locking in…' : `Lock in ${LABEL[BUCKETS[pick]!]} runs`}
            </button>
            <p className="help">{error ?? (locked ? `Points land when over ${overNo} ends.` : 'One call per over, and it can’t be changed.')}</p>
          </div>
        </>
      )}

      <section className="closes card" aria-label="This over so far">
        <strong>{board.ballsLeftInOver > 0 && board.ballsLeftInOver < 6 ? <>Closes in<br />{board.ballsLeftInOver} {board.ballsLeftInOver === 1 ? 'ball' : 'balls'}</> : <>Closes at<br />the first ball</>}</strong>
        <span className="balls">{strip.slice(-6).map((v, i) => <Ball key={i} v={v} size={34} />)}</span>
      </section>

      <h2 className="h-sec" style={{ margin: '24px 20px 10px' }}>Your calls</h2>
      <div className="calls" style={{ marginBottom: 130 }}>
        {user && mine.length === 0 && <p style={{ color: 'var(--quiet-sky)', padding: '0 6px' }}>No calls yet. Pick a box above.</p>}
        {mine.slice(0, 6).map((m) => (
          <div key={`${m.game}-${m.innings}-${m.over}`} className="call row-card">
            <span><strong>Over {m.over}</strong>, you said {LABEL[m.bucket]}{m.settled_at ? `, went for ${m.actual ?? 0}` : ''}</span>
            {m.settled_at ? <strong className="pts">+{m.points ?? 0}</strong> : <span className="open">Open</span>}
          </div>
        ))}
      </div>
    </main>
  );
}

const ordinal = (n: number) => { const v = n % 100; return `${n}${v >= 11 && v <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10 < 4 ? n % 10 : 0]}`; };
