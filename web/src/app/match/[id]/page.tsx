'use client';
import Image from 'next/image';
import Link from 'next/link';
import { useState } from 'react';
import Ball from '@/components/Ball';
import Crest from '@/components/Crest';
import Gate from '@/components/Gate';
import { ballLabel, shotEnd, surname } from '@/lib/format';
import { useLive } from '@/lib/live';
import type { BallMsg, Scoreboard } from '@/lib/types';

const BIG: Record<string, { text: string; bg: string; ink: string }> = {
  W: { text: 'Wicket!', bg: 'linear-gradient(165deg, #FF5247, #C20D1C)', ink: '#FFFFFF' },
  '6': { text: 'Six!', bg: 'linear-gradient(165deg, #FFB765, #FB6A1C)', ink: '#1F0C00' },
  '4': { text: 'Four!', bg: 'linear-gradient(165deg, #3E6DFF, #1C3FD6)', ink: '#FFFFFF' },
};

export default function Live() {
  return <Gate><LiveScreen /></Gate>;
}

function LiveScreen() {
  const live = useLive();
  // Pausing freezes what is drawn. The socket keeps running, so un-pausing jumps straight to now.
  const [frozen, setFrozen] = useState<{ score: Scoreboard; balls: BallMsg[] } | null>(null);
  const score = (frozen?.score ?? live.score)!;
  const balls = frozen?.balls ?? live.balls;
  const last = balls.at(-1);
  const card = score.innings_cards[score.innings_cards.length - 1];
  const crease = [score.striker, score.nonStriker].filter(Boolean).flatMap((n) => { const b = card?.batting.find((x) => x.name === n); return b ? [{ ...b, on: n === score.striker }] : []; });
  const pad = score.thisOver.length || score.ballsLeftInOver < 6 ? score.ballsLeftInOver : 6;
  const strip = [...score.thisOver, ...Array.from({ length: pad }, () => 'next')];
  const end = last ? shotEnd(last.shot.angle, last.shot.dist) : null;
  const lift = last?.v === '6' ? 150 : last?.v === 'W' ? 70 : 10;
  const big = last ? BIG[last.v] : undefined;
  const shotColor = last?.v === 'W' ? '#FF5A4A' : last?.v === '6' ? '#FFA04D' : '#FFFFFF';
  const isLive = live.connection === 'live' && !frozen;
  const need = score.complete ? score.result! : score.need !== null ? `Need ${score.need} from ${score.ballsLeft} balls` : `Run rate ${score.runRate.toFixed(2)}`;

  return (
    <main className="screen">
      <div className="hero">
        <div className="hero-stage">
          <Image className="ground" src="/img/ground.webp" alt="Cricket ground on a sunny afternoon, fielders in orange" width={390} height={480} priority />
          <div className="hero-fade" />
          {end && last && (
            <>
              <svg key={last.seq} width="390" height="480" viewBox="0 0 390 480" role="img" aria-label={ballLabel(last)}>
                {['9', '3.5'].map((w, i) => (
                  <path key={w} d={`M198 295 Q${(198 + end.x) / 2} ${(295 + end.y) / 2 - lift} ${end.x} ${end.y}`} fill="none" stroke={shotColor} strokeWidth={w} strokeLinecap="round" strokeDasharray="620" opacity={i ? 1 : 0.28} style={{ animation: 'draw 0.8s ease-out' }} />
                ))}
              </svg>
              <div style={{ position: 'absolute', left: 0, top: 56, width: 0, height: 0 }}>
                <Image src="/img/spark.webp" alt="" width={26} height={26} style={{ position: 'absolute', left: end.x - 13, top: end.y - 13, maxWidth: 'none', filter: 'drop-shadow(0 0 8px rgba(255,255,255,0.8))' }} />
              </div>
            </>
          )}
        </div>

        <header className="hero-header">
          <Link href="/matches" aria-label="All matches" className="icon-btn glass"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#0B1F4A" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 5 L8 12 L15 19" /></svg></Link>
          <div className={`live-pill${isLive ? '' : ' off'}`} role="status"><i />{frozen ? 'Paused' : live.connection === 'live' ? 'Live' : live.connection === 'connecting' ? 'Connecting' : 'Offline'}</div>
          <button type="button" className="icon-btn glass" aria-pressed={!!frozen} aria-label={frozen ? 'Resume live updates' : 'Pause live updates'} onClick={() => setFrozen(frozen ? null : { score: live.score!, balls: live.balls })}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#0B1F4A" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={frozen ? 'M8 5 L18 12 L8 19 Z' : 'M9 6 v12 M15 6 v12'} /></svg>
          </button>
        </header>

        <section className="hero-score" aria-label="Score">
          <h1 className="tabular">{score.runs}/{score.wickets}</h1>
          <div className="team"><Crest team={score.batting.code} size={22} /><span>{score.batting.name}, {score.overs} overs</span></div>
        </section>
        <div className="hero-need"><div>{need}</div></div>
        {big && last && (
          <div className="hero-big" key={last.seq}>
            {last.v === 'W'
              ? <Link href={`/match/${live.matchId}/wicket`} aria-label={`Wicket. ${ballLabel(last)}. Open the wicket moment`} style={{ background: big.bg, color: big.ink }}>{big.text}</Link>
              : <span style={{ background: big.bg, color: big.ink }}>{big.text}</span>}
          </div>
        )}
        {last && <div className="hero-label"><div>{ballLabel(last)}</div></div>}
      </div>

      <section aria-label="This over" className="over-card card">
        <div className="over-head"><h2>Over {score.overNo}</h2><span>{score.bowler ? `${surname(score.bowler)} bowling, ` : ''}{score.overRuns} {score.overRuns === 1 ? 'run' : 'runs'}</span></div>
        <div className="over-strip">{strip.map((v, i) => <Ball key={i} v={v} size={strip.length > 6 ? 40 : 46} />)}</div>
        <div className="bats">
          {crease.map((p) => (
            <div key={p.name} className="bat" style={{ background: p.on ? 'var(--royal)' : 'var(--mist)', color: p.on ? '#fff' : 'var(--navy)' }}>
              <span className="name">{surname(p.name)}{p.on && <span className="sr-only"> on strike</span>}</span>
              <span><strong className="n">{p.r}</strong> <span style={{ fontSize: 13 }}>({p.b})</span></span>
            </div>
          ))}
        </div>
      </section>

      {score.predictOver !== null ? (
        <Link href={`/match/${live.matchId}/predict`} className="cta">
          <span className="t"><strong>Call over {score.predictOver}</strong><span>{score.ballsLeftInOver > 0 && score.ballsLeftInOver < 6 ? `${score.ballsLeftInOver} ${score.ballsLeftInOver === 1 ? 'ball' : 'balls'} left to lock it in` : 'Last chance before the first ball'}</span></span>
          <span className="img"><Image src="/img/stumps.webp" alt="" width={112} height={172} /></span>
        </Link>
      ) : (
        <div className="cta" style={{ pointerEvents: 'none' }}><span className="t"><strong>Innings break</strong><span>Predictions open with the next over</span></span></div>
      )}

      <section aria-label="Ball by ball" className="feed">
        <h2 className="h-sec">Ball by ball</h2>
        {balls.length === 0 && <p style={{ margin: '0 6px', color: 'var(--quiet-sky)' }}>The first ball is on its way.</p>}
        <ol className="stack" style={{ listStyle: 'none' }}>
          {balls.slice(-8).reverse().map((f) => (
            <li key={f.seq} className="feed-item">
              <Ball v={f.v} size={44} />
              <div><div className="meta">{f.at}, {surname(f.bowler)} to {surname(f.striker)}</div><div>{f.commentary}</div></div>
            </li>
          ))}
        </ol>
      </section>
    </main>
  );
}
