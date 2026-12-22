'use client';
import Image from 'next/image';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import type { Scoreboard } from '@/lib/types';

interface Admin {
  simulator: { paused: boolean; intervalMs: number };
  fansConnected: number;
  lastSeq: number;
  gaps: number;
  fanout: { lastMs: number | null; p95Ms: number | null; samples: number };
  blockedMessages: number;
  plainCommentary: number;
  aiConfigured: boolean;
}

export default function AdminPage() {
  const { user, token, ready } = useAuth();
  const [d, setD] = useState<Admin | null>(null);
  const [score, setScore] = useState<Scoreboard | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token) return;
    const [a, s] = await Promise.all([api<Admin>('/matches/demo/admin', { token }), api<Scoreboard>('/matches/demo/scoreboard')]);
    if (a.ok) { setD(a.data); setError(null); } else setError(a.status === 403 ? 'forbidden' : 'failed');
    if (s.ok) setScore(s.data);
  }, [token]);
  useEffect(() => { void load(); const t = setInterval(load, 3000); return () => clearInterval(t); }, [load]);

  async function act(body: object) {
    await api('/matches/demo/simulate', { token, body });
    await load();
  }

  if (!ready) return <div className="screen-pad"><div className="skel" style={{ height: 200 }} role="status" aria-label="Loading" /></div>;
  if (!user || user.role !== 'admin' || error === 'forbidden') {
    return (
      <section className="state" style={{ marginTop: 60 }}>
        <h2>Admins only</h2>
        <p>{user ? 'Your account is a fan account. Match control is for admins.' : 'Sign in with an admin account to control the match.'}</p>
        <Link href={user ? '/matches' : '/'} className="btn btn-navy">{user ? 'Back to matches' : 'Sign in'}</Link>
      </section>
    );
  }
  const p95 = d?.fanout.p95Ms ?? 0;
  return (
    <main className="screen-pad">
      <header style={{ padding: '0 6px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <Link href="/matches" className="link-btn" style={{ fontWeight: 700 }}>Matches</Link>
        <span className="row-card" style={{ padding: '7px 14px', borderRadius: 16, fontSize: 14, fontWeight: 600 }}>Admin</span>
      </header>
      <h1 className="h-page" style={{ margin: '4px 6px 0' }}>Match control</h1>

      <section className="admin-hero" aria-label="Simulator">
        <Image className="bg" src="/img/ground.webp" alt="" width={362} height={446} />
        <div className="shade" />
        <div className="in">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <div>
              <h2 style={{ fontFamily: 'var(--sora)', fontSize: 18, fontWeight: 700, letterSpacing: '-0.03em' }}>{d?.simulator.paused ? 'Simulator is paused' : 'Simulator is bowling'}</h2>
              <div style={{ marginTop: 2, fontSize: 14, color: '#E4ECFF' }}>Match demo, innings {score?.innings ?? 1}</div>
            </div>
            <strong style={{ fontFamily: 'var(--sora)', fontSize: 28, lineHeight: 1, fontWeight: 700, letterSpacing: '-0.05em' }}>{score ? `${score.runs}/${score.wickets}` : ''}</strong>
          </div>
          <fieldset style={{ border: 0, margin: '22px 0 0', padding: 0 }}>
            <legend style={{ padding: 0, marginBottom: 8, fontSize: 14, color: '#E4ECFF' }}>Time between balls</legend>
            <div className="seg dark-pill">
              {[2000, 3000].map((ms) => <button key={ms} type="button" aria-pressed={d?.simulator.intervalMs === ms} onClick={() => act({ action: 'interval', intervalMs: ms })}>{ms / 1000} seconds</button>)}
            </div>
          </fieldset>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginTop: 14 }}>
            <button type="button" className="btn-sm" style={{ background: 'var(--orange)', color: 'var(--orange-ink)', boxShadow: 'var(--shadow-orange)' }} onClick={() => act({ action: d?.simulator.paused ? 'resume' : 'pause' })}>{d?.simulator.paused ? 'Resume' : 'Pause'}</button>
            <button type="button" className="btn-sm glass glass-90" onClick={() => { if (confirm('Start a fresh match now?')) void act({ action: 'restart' }); }}>Restart match</button>
          </div>
        </div>
      </section>

      <section className="card" style={{ marginTop: 12, padding: 18 }} aria-label="Ball delivery">
        <h2 style={{ fontFamily: 'var(--sora)', fontSize: 18, fontWeight: 700, letterSpacing: '-0.03em' }}>Ball delivery</h2>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 10 }}>
          <strong style={{ fontFamily: 'var(--sora)', fontSize: 52, lineHeight: 1, fontWeight: 700, letterSpacing: '-0.06em', color: 'var(--royal-text)' }}>{d?.fanout.p95Ms ?? '–'}</strong>
          <span style={{ lineHeight: 1.25, fontWeight: 600 }}>ms to fan out<br />(95th percentile)</span>
        </div>
        <div className="gauge" role="img" aria-label={`${p95} of the 1000 millisecond limit`}><i style={{ width: `${Math.min(100, p95 / 10)}%` }} /></div>
        <div style={{ display: 'flex', justifyContent: 'space-between', margin: '6px 0 10px', fontSize: 14, color: 'var(--quiet)' }}><span>0</span><span>Limit 1,000 ms</span></div>
        <dl>
          <div className="dl-row"><dt>Fans connected</dt><dd>{d?.fansConnected ?? '–'}</dd></div>
          <div className="dl-row"><dt>Last ball number</dt><dd>{d?.lastSeq ?? '–'}</dd></div>
          <div className="dl-row"><dt>Gaps in the sequence</dt><dd>{d?.gaps ?? '–'}</dd></div>
        </dl>
      </section>

      <section className="card" style={{ marginTop: 12, padding: 18 }} aria-label="AI">
        <h2 style={{ fontFamily: 'var(--sora)', fontSize: 18, fontWeight: 700, margin: '0 0 8px' }}>AI</h2>
        <dl>
          <div className="dl-row"><dt>AI providers</dt><dd>{d ? (d.aiConfigured ? 'On' : 'Off, plain lines') : '–'}</dd></div>
          <div className="dl-row"><dt>Balls on plain commentary</dt><dd>{d?.plainCommentary ?? '–'}</dd></div>
          <div className="dl-row"><dt>Chat messages blocked</dt><dd>{d?.blockedMessages ?? '–'}</dd></div>
        </dl>
      </section>
      {error === 'failed' && <p role="alert" style={{ margin: 12, color: '#A81B10', fontWeight: 600 }}>Could not load the latest numbers. Retrying.</p>}
    </main>
  );
}
