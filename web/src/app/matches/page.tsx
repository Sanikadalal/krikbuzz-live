'use client';
import Image from 'next/image';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import Crest from '@/components/Crest';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import type { LeaderRow, MatchSummary } from '@/lib/types';

function when(iso: string | null): [string, string] {
  if (!iso) return ['', ''];
  const d = new Date(iso);
  const day = d.toDateString() === new Date().toDateString() ? 'Today' : d.toDateString() === new Date(Date.now() + 864e5).toDateString() ? 'Tomorrow' : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  return [day, d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true })];
}

export default function Matches() {
  const [alerts, setAlerts] = useState<NotificationPermission | 'unsupported'>('unsupported');
  useEffect(() => { if ('Notification' in window) setAlerts(Notification.permission); }, []);
  const { user, token, signOut } = useAuth();
  const [matches, setMatches] = useState<MatchSummary[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [mine, setMine] = useState<LeaderRow | null>(null);

  const load = useCallback(async () => {
    setFailed(false);
    const r = await api<{ matches: MatchSummary[] }>('/matches');
    if (r.ok) setMatches(r.data.matches); else setFailed(true);
  }, []);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (!user) return;
    api<{ leaderboard: LeaderRow[] }>('/matches/demo/leaderboard').then((r) => {
      if (r.ok) setMine(r.data.leaderboard.find((l) => l.userId === user.id) ?? null);
    });
  }, [user, token]);

  const live = matches?.find((m) => m.status === 'live');
  const upcoming = matches?.filter((m) => m.status === 'upcoming') ?? [];
  const finished = matches?.filter((m) => m.status === 'finished') ?? [];
  const s = live?.score;

  return (
    <main className="screen-pad">
      <header className="matches-head">
        <h1 className="h-page">Matches</h1>
        {user ? (
          <Link href="/match/demo/leaderboard" className="chip-link glass">{mine ? `${mine.points} pts` : 'Leaderboard'}</Link>
        ) : (
          <Link href="/" className="chip-link glass">Sign in</Link>
        )}
      </header>

      {failed && (
        <section className="state" style={{ margin: '16px 0 0' }} role="alert">
          <h2>We can’t load matches</h2>
          <p>Check your connection. This usually clears in a few seconds.</p>
          <button className="btn btn-navy" onClick={load}>Try again</button>
        </section>
      )}
      {!matches && !failed && <div className="skel" style={{ height: 392, marginTop: 16, borderRadius: 34 }} aria-label="Loading matches" role="status" />}

      {live && s && (
        <Link href={`/match/${live.id}`} className="hero-card" aria-label={`Open live match, ${s.batting.short} ${s.runs} for ${s.wickets}${s.target ? ` chasing ${s.target}` : ''}`}>
          <Image src="/img/ground.webp" alt="" width={442} height={544} />
          <div className="shade" />
          <div className="top"><span className="live-pill"><i />Live, {s.overs} overs</span></div>
          <div className="body">
            <div className="team-line"><Crest team={s.batting.code} size={38} /><strong style={{ fontSize: 18 }}>{s.batting.name}</strong><strong className="big-score">{s.runs}/{s.wickets}</strong></div>
            <div className="team-line">
              <Crest team={s.bowling.code} size={38} />
              <span style={{ fontSize: 18, fontWeight: 600 }}>{s.bowling.name}</span>
              <span className="small-score">{s.innings === 2 ? `${(s.target ?? 1) - 1}/${s.innings_cards[0]?.wickets ?? 0}` : 'to bat'}</span>
            </div>
            <div className="need-bar">
              <span>{s.need !== null ? `${s.batting.short} need ${s.need} from ${s.ballsLeft}` : `Run rate ${s.runRate.toFixed(2)}`}</span>
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#1F0C00" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 12 h16 M14 6 L20 12 L14 18" /></svg>
            </div>
          </div>
        </Link>
      )}

      {upcoming.length > 0 && (<>
        <h2 className="h-sec" style={{ margin: '24px 6px 10px' }}>Up next</h2>
        <div className="stack" style={{ gap: 10 }}>
          {upcoming.map((m) => { const [d, t] = when(m.startsAt); return (
            <div key={m.id} className="card fixture">
              <div className="teams"><span><Crest team={m.home.code} size={28} />{m.home.name}</span><span><Crest team={m.away.code} size={28} />{m.away.name}</span></div>
              <span className="when">{d}<br />{t}</span>
            </div>); })}
        </div>
      </>)}

      {finished.length > 0 && (<>
        <h2 className="h-sec" style={{ margin: '24px 6px 10px' }}>Finished</h2>
        <div className="stack" style={{ gap: 10 }}>
          {finished.map((m) => (
            <div key={m.id} className="card fixture">
              <div className="teams"><span><Crest team={m.home.code} size={28} />{m.home.name}</span><span><Crest team={m.away.code} size={28} />{m.away.name}</span></div>
              <span className="when">{m.resultText}</span>
            </div>))}
        </div>
      </>)}

      {matches && !live && upcoming.length === 0 && finished.length === 0 && (
        <section className="state dark-state" style={{ margin: '16px 0 0' }}>
          <h2>Covers are on</h2>
          <p>No matches today. The demo match never stops, though.</p>
          <Link href="/match/demo" className="btn btn-orange">Watch the demo</Link>
        </section>
      )}

      {alerts !== 'unsupported' && (
        <button className="link-btn" style={{ margin: '24px auto 0' }} disabled={alerts !== 'default'} onClick={() => Notification.requestPermission().then((p) => setAlerts(p))}>
          {alerts === 'granted' ? 'Wicket alerts are on' : alerts === 'denied' ? 'Wicket alerts are blocked in this browser' : 'Turn on wicket alerts'}
        </button>
      )}
      {user && <button className="link-btn" style={{ margin: '24px auto 0' }} onClick={signOut}>Sign out ({user.name})</button>}
      {user?.role === 'admin' && <Link href="/admin" className="link-btn" style={{ margin: '0 auto' }}>Match control</Link>}
    </main>
  );
}
