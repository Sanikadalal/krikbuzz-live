'use client';
import Image from 'next/image';
import { useEffect, useRef, useState } from 'react';
import Ball from '@/components/Ball';
import Gate from '@/components/Gate';
import { api } from '@/lib/api';
import { useLive } from '@/lib/live';

interface Answer {
  answer: string;
  refused: boolean;
  headline?: { value: string; label: string };
  evidence: { seq: number; at: string; v: string }[];
}
interface Recognizer {
  lang: string;
  interimResults: boolean;
  onresult: (e: { results: { transcript: string }[][] }) => void;
  onerror: () => void;
  onend: () => void;
  start: () => void;
}
interface Turn { q: string; a: Answer | null; failed?: boolean }

const SUGGESTED = ['Who is the top scorer?', 'Best over so far?', 'Most dot balls?', 'How many sixes?', 'Run rate?'];

export default function Ask() {
  return <Gate><AskScreen /></Gate>;
}

function AskScreen() {
  const { matchId } = useLive();
  const [turns, setTurns] = useState<Turn[]>([]);
  const [q, setQ] = useState('');
  const [listening, setListening] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const hasVoice = typeof window !== 'undefined' && ('SpeechRecognition' in window || 'webkitSpeechRecognition' in window);

  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [turns.length]);

  async function ask(question: string) {
    const text = question.trim();
    if (!text) return;
    setQ('');
    const i = turns.length;
    setTurns((t) => [...t, { q: text, a: null }]);
    const r = await api<Answer>(`/matches/${matchId}/ask`, { body: { question: text } });
    setTurns((t) => t.map((x, k) => (k === i ? { q: text, a: r.ok ? r.data : null, failed: !r.ok } : x)));
  }

  function listen() {
    const w = window as unknown as { SpeechRecognition?: new () => Recognizer; webkitSpeechRecognition?: new () => Recognizer };
    const SR = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!SR) return;
    const rec = new SR();
    rec.lang = 'en-IN';
    rec.interimResults = false;
    rec.onresult = (e) => { setListening(false); void ask(e.results[0][0].transcript); };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    setListening(true);
    rec.start();
  }

  return (
    <main className="screen chat-screen">
      <Image className="ask-ball" src="/img/ball.webp" alt="" width={214} height={214} />
      <h1 className="h-page" style={{ position: 'relative', padding: '54px 20px 0' }}>Ask the match</h1>

      <div className="chat-log" role="log" aria-live="polite" aria-label="Questions and answers">
        {turns.length === 0 && (
          <p style={{ color: 'var(--quiet-sky)', padding: '0 6px' }}>Ask about any ball already bowled. I only answer from the match data, and I’ll say so when I can’t.</p>
        )}
        {turns.map((t, i) => (
          <div key={i} style={{ display: 'contents' }}>
            <div className="bubble-me">{t.q}</div>
            {!t.a && !t.failed && <div className="refusal" role="status"><span className="spinner" style={{ display: 'inline-block', width: 16, height: 16, borderWidth: 2, verticalAlign: -3, marginRight: 8 }} />Checking the balls…</div>}
            {t.failed && <div className="refusal" role="alert"><strong>That didn’t go through.</strong> Check your connection and ask again.</div>}
            {t.a?.refused && <div className="refusal"><strong>I can’t answer that from this match.</strong> I only use balls already bowled.</div>}
            {t.a && !t.a.refused && (
              <article className="ask-answer">
                {t.a.headline && <div className="fig"><strong>{t.a.headline.value}</strong><span>{t.a.headline.label}</span></div>}
                <p>{t.a.answer}</p>
                {t.a.evidence.length > 0 && (
                  <div className="evidence">
                    <h3>The {t.a.evidence.length} {t.a.evidence.length === 1 ? 'ball' : 'balls'} behind this</h3>
                    <div className="grid">{t.a.evidence.map((e) => <div key={e.seq}><Ball v={e.v} size={29} />{e.at}</div>)}</div>
                  </div>
                )}
              </article>
            )}
          </div>
        ))}
        <div ref={end} />
      </div>

      <div className="composer-wrap" style={{ paddingTop: 4 }}>
        <div className="suggest" style={{ padding: 0 }}>{SUGGESTED.map((s) => <button key={s} type="button" onClick={() => ask(s)}>{s}</button>)}</div>
        <form className="composer glass glass-90" onSubmit={(e) => { e.preventDefault(); void ask(q); }}>
          <label htmlFor="q" className="sr-only">Your question</label>
          <input id="q" type="text" maxLength={300} autoComplete="off" placeholder="Ask about any ball bowled" value={q} onChange={(e) => setQ(e.target.value)} />
          {hasVoice && (
            <button type="button" className="send mic" aria-pressed={listening} aria-label={listening ? 'Listening, tap to wait' : 'Ask with your voice'} onClick={listen}>
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3 a3 3 0 0 1 3 3 v6 a3 3 0 0 1 -6 0 v-6 a3 3 0 0 1 3 -3 Z M5 11 a7 7 0 0 0 14 0 M12 18 v3" /></svg>
            </button>
          )}
          <button type="submit" className="send" aria-label="Ask" disabled={!q.trim()}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#1F0C00" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 20 V5 M5 12 L12 5 L19 12" /></svg>
          </button>
        </form>
      </div>
    </main>
  );
}
