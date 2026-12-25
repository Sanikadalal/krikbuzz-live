'use client';
import Image from 'next/image';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import Crest from '@/components/Crest';
import Gate from '@/components/Gate';
import { useLive } from '@/lib/live';

export default function CardPage() {
  return <Gate><CardScreen /></Gate>;
}

function CardScreen() {
  const { score } = useLive();
  const cards = score!.innings_cards;
  const [pick, setPick] = useState<number | null>(null);
  const idx = pick ?? cards.length - 1;
  const inn = cards[idx]!;
  const [sum, setSum] = useState<{ headline: string; highlights: string[]; source: string } | null | 'error'>(null);
  useEffect(() => {
    let live = true;
    setSum(null);
    api(`/matches/${score!.matchId}/summary?innings=${inn.innings}`).then((r) => { if (live) setSum(r.ok ? r.data : 'error'); });
    return () => { live = false; };
  }, [score, inn.innings]);
  const notOut = inn.batting.filter((b) => !b.out && !inn.ended).map((b) => b.name);

  return (
    <main className="screen">
      <div className="card-top">
        <Image src="/img/ground.webp" alt="" width={510} height={628} />
        <div className="veil" />
        <h1 className="h-page">Scorecard</h1>
      </div>
      <div role="group" aria-label="Innings" className="innings-tabs">
        {cards.map((c, i) => (
          <button key={c.innings} type="button" aria-pressed={i === idx} onClick={() => setPick(i)} className={`innings-tab ${i === idx ? 'on' : 'glass glass-90'}`}>
            <span className="t"><Crest team={c.teamCode} size={26} />{c.teamName.split(' ')[1]}</span>
            <span className="s tabular">{c.runs}/{c.wickets}</span>
            <span className="o">{c.overs} overs</span>
          </button>
        ))}
      </div>

      <section className="sheet card" aria-label="Innings summary" aria-live="polite">
        <h2 className="h-sec" style={{ margin: '0 0 8px', fontSize: 17 }}>Innings summary</h2>
        {sum === null && <div className="skel" style={{ height: 76, borderRadius: 16 }} role="status" aria-label="Loading summary" />}
        {sum === 'error' && <p style={{ color: 'var(--quiet)' }}>No summary yet. It appears once balls are bowled.</p>}
        {sum && sum !== 'error' && (<>
          <p style={{ fontWeight: 600 }}>{sum.headline}</p>
          <ul style={{ margin: '8px 0 0', paddingLeft: 18, color: 'var(--quiet)' }}>{sum.highlights.map((h) => <li key={h}>{h}</li>)}</ul>
          <p style={{ margin: '8px 0 0', fontSize: 13, color: 'var(--quiet)' }}>{sum.source === 'plain' ? 'Built from the scorecard.' : 'Worded by AI from the scorecard numbers.'}</p>
        </>)}
      </section>

      <section className="sheet card" aria-label="Batting">
        <table className="t">
          <thead><tr><th scope="col" style={{ width: '43%' }}>Batting</th><th scope="col" style={{ width: '11%' }}>R</th><th scope="col" style={{ width: '11%' }}>B</th><th scope="col" style={{ width: '9%' }}>4s</th><th scope="col" style={{ width: '9%' }}>6s</th><th scope="col" style={{ width: '17%' }}>SR</th></tr></thead>
          <tbody>
            {inn.batting.map((b) => {
              const live = notOut.includes(b.name);
              return (
                <tr key={b.name}>
                  <th scope="row"><span className={live ? 'me' : ''}>{b.name}</span><div className="sub">{b.out ? b.how : 'not out'}</div></th>
                  <td><strong className={live ? 'me' : ''}>{b.r}</strong></td><td>{b.b}</td><td>{b.fours}</td><td>{b.sixes}</td><td>{b.sr.toFixed(1)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <div className="extras">
          <span>Extras {inn.extras.total} <span style={{ color: 'var(--quiet)' }}>({inn.extras.wd} wd, {inn.extras.nb} nb, {inn.extras.lb} lb)</span></span>
          <strong>Total {inn.runs}/{inn.wickets}</strong>
        </div>
      </section>

      <section className="sheet card" aria-label="Bowling" style={{ paddingBottom: 8 }}>
        <table className="t">
          <thead><tr><th scope="col" style={{ width: '44%' }}>Bowling</th><th scope="col" style={{ width: '12%' }}>O</th><th scope="col" style={{ width: '10%' }}>M</th><th scope="col" style={{ width: '11%' }}>R</th><th scope="col" style={{ width: '9%' }}>W</th><th scope="col" style={{ width: '14%' }}>Econ</th></tr></thead>
          <tbody>
            {inn.bowling.map((b) => (
              <tr key={b.name}>
                <th scope="row"><span className={b.name === score!.bowler && idx === cards.length - 1 ? 'me' : ''}>{b.name}</span></th>
                <td>{b.overs}</td><td>{b.m}</td><td>{b.r}</td><td><strong>{b.w}</strong></td><td>{b.econ.toFixed(2)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {inn.bowling.length === 0 && <p style={{ padding: '8px 0', color: 'var(--quiet)' }}>No one has bowled yet.</p>}
      </section>
    </main>
  );
}
