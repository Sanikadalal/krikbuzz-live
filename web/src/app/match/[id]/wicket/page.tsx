'use client';
import Image from 'next/image';
import Link from 'next/link';
import Gate from '@/components/Gate';
import { surname } from '@/lib/format';
import { useLive } from '@/lib/live';

// 24 rays drawn from the stumps' focal point, as in the design.
const RAYS = Array.from({ length: 24 }, (_, i) => {
  const a = (i * 15 * Math.PI) / 180;
  const p = (r: number, off: number) => `${(195 + Math.cos(a + off) * r).toFixed(0)} ${(330 + Math.sin(a + off) * r).toFixed(0)}`;
  return `M195 330 L${p(900, 0)} L${p(900, 0.13)} Z`;
});

export default function Wicket() {
  return <Gate><WicketScreen /></Gate>;
}

function WicketScreen() {
  const { balls, score, matchId } = useLive();
  // Only wickets from the game on the scoreboard: the card lookup below needs the same game.
  const w = [...balls].reverse().find((b) => b.wicket && b.dismissal && b.game === score?.game);
  const card = score?.innings_cards.find((c) => c.innings === w?.innings);
  const line = card?.batting.find((b) => b.name === w?.dismissal?.batter);

  if (!w || !w.dismissal) {
    return (
      <section className="state" style={{ marginTop: 60 }}>
        <h2>No wicket yet</h2>
        <p>When one falls, it shows up here with the batter’s innings.</p>
        <Link href={`/match/${matchId}`} className="btn btn-navy">Back to live</Link>
      </section>
    );
  }
  const sr = line && line.b ? line.sr.toFixed(1) : '0.0';
  return (
    <main className="wicket">
      <svg className="rays" width="390" height="844" viewBox="0 0 390 844" aria-hidden="true"><g fill="#FFFFFF" opacity="0.1">{RAYS.map((d) => <path key={d} d={d} />)}</g></svg>
      <Link href={`/match/${matchId}`} aria-label="Close" className="close"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true"><path d="M6 6 L18 18 M18 6 L6 18" /></svg></Link>
      <div className="where">{w.at}, {surname(w.bowler)} to {surname(w.striker)}</div>
      <h1>Wicket</h1>
      <Image className="stumps" src="/img/stumps.webp" alt="Ball smashing the stumps, bails flying" width={296} height={455} />
      <section className="sheet" aria-label="Dismissed batter">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <div><h2>{w.dismissal.batter}</h2><div style={{ marginTop: 3, color: 'var(--quiet)' }}>{w.dismissal.text}</div></div>
          <div className="runs">{line?.r ?? 0}</div>
        </div>
        <div className="mini-stats">
          <div><b>{line?.b ?? 0}</b><span>balls</span></div>
          <div><b>{line?.fours ?? 0}</b><span>fours</span></div>
          <div><b>{line?.sixes ?? 0}</b><span>{line?.sixes === 1 ? 'six' : 'sixes'}</span></div>
          <div><b>{sr}</b><span>rate</span></div>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 14, fontWeight: 600 }}>
          <span>{card?.teamName.split(' ')[1] ?? ''} {card?.runs}/{card?.wickets}</span>
          <span>{score?.striker ? `At the crease, ${surname(score.striker)}` : 'Innings over'}</span>
        </div>
      </section>
      <div className="actions">
        <button type="button" className="btn btn-ghost-w" onClick={() => { const t = `${w.dismissal!.batter} ${w.dismissal!.text}, ${line?.r ?? 0}. Krikbuzz Live`; if (navigator.share) void navigator.share({ text: t }).catch(() => {}); else void navigator.clipboard?.writeText(t); }}>Share</button>
        <Link href={`/match/${matchId}`} className="btn btn-white">Back to live</Link>
      </div>
    </main>
  );
}
