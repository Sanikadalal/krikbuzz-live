'use client';
import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import Ball from '@/components/Ball';
import Gate from '@/components/Gate';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { ballLabel } from '@/lib/format';
import { useLive } from '@/lib/live';

const COLOURS = ['#7A3FF2', '#0B7F6B', '#C22A6B', '#C9452B', '#0E6E8C', '#8A5A1C'];
const colour = (name: string) => COLOURS[[...name].reduce((s, c) => s + c.charCodeAt(0), 0) % COLOURS.length]!;

type Item =
  | { kind: 'msg'; id: string; ts: number; mine: boolean; name: string; text: string }
  | { kind: 'ball'; id: string; ts: number; v: string; label: string };

export default function Chat() {
  return <Gate><ChatScreen /></Gate>;
}

function ChatScreen() {
  const { chat, balls, score, matchId } = useLive();
  const { user, token } = useAuth();
  const [text, setText] = useState('');
  const [blocked, setBlocked] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);

  const items = useMemo<Item[]>(() => {
    const m: Item[] = chat.map((c) => ({ kind: 'msg', id: `c${c.id}`, ts: Date.parse(c.ts), mine: c.user.id === user?.id, name: c.user.name, text: c.text }));
    // Boundaries, sixes and wickets drop into the conversation as markers so chat reads like the match.
    const b: Item[] = balls.filter((x) => ['4', '6', 'W'].includes(x.v)).map((x) => ({ kind: 'ball', id: `b${x.seq}`, ts: Date.parse(x.ts), v: x.v, label: `${x.at}, ${ballLabel(x)}` }));
    return [...m, ...b].sort((x, y) => x.ts - y.ts).slice(-30);
  }, [chat, balls, user]);

  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [items.length]);
  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const body = text.trim();
    if (!body || !token || busy || cooldown > 0) return;
    setBusy(true);
    setError(null);
    setBlocked(null);
    const r = await api<{ retryAfterMs?: number; message?: string }>(`/matches/${matchId}/chat`, { token, body: { text: body } });
    setBusy(false);
    if (r.ok) setText('');
    else if (r.status === 422) setBlocked(body);
    else if (r.status === 429) setCooldown(Math.ceil((r.data.retryAfterMs ?? 6000) / 1000));
    else setError(r.status === 0 ? 'We can’t reach the server. Your message is still here, try again.' : 'That message did not send.');
  }

  return (
    <main className="screen chat-screen">
      <Image className="chat-bg" src="/img/ground.webp" alt="" width={510} height={628} />
      <header className="page-head">
        <h1 className="h-page">Fan chat</h1>
        <Link href={`/match/${matchId}`} className="chip-link dark-pill" style={{ background: 'rgba(11,31,74,0.86)' }}>{score!.runs}/{score!.wickets}, {score!.overs}</Link>
      </header>

      <div className="chat-log" role="log" aria-live="polite" aria-label="Fan chat messages">
        {items.length === 0 && <p style={{ textAlign: 'center', color: 'var(--quiet-sky)' }}>Nobody has said anything yet. Start it off.</p>}
        {items.map((it) => it.kind === 'ball' ? (
          <div key={it.id} className="marker"><Ball v={it.v} size={32} />{it.label}</div>
        ) : it.mine ? (
          <div key={it.id} className="bubble-me">{it.text}</div>
        ) : (
          <div key={it.id} className="msg">
            <span aria-hidden="true" className="av" style={{ background: colour(it.name) }}>{it.name[0]?.toUpperCase()}</span>
            <div><div className="who">{it.name}</div><div className="bubble">{it.text}</div></div>
          </div>
        ))}
        {blocked && (
          <div className="blocked" role="alert"><div className="ghost">{blocked}</div><span>Not sent, because it looks abusive.</span></div>
        )}
        <div ref={end} />
      </div>

      <div className="composer-wrap">
        {cooldown > 0 && <p className="rate-note" role="status">Five messages in 10 seconds is the limit. You can send again in {cooldown} {cooldown === 1 ? 'second' : 'seconds'}.</p>}
        {error && <p className="rate-note" role="alert" style={{ color: '#A81B10' }}>{error}</p>}
        {user ? (
          <form onSubmit={send} className="composer glass glass-90">
            <label htmlFor="msg" className="sr-only">Message</label>
            <input id="msg" type="text" maxLength={280} autoComplete="off" placeholder="Say something about the match" value={text} onChange={(e) => setText(e.target.value)} />
            <button type="submit" className="send" disabled={cooldown > 0 || busy || !text.trim()} aria-label={cooldown > 0 ? `Send, available in ${cooldown} seconds` : 'Send'}>
              {cooldown > 0 ? cooldown : <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#1F0C00" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 20 V5 M5 12 L12 5 L19 12" /></svg>}
            </button>
          </form>
        ) : (
          <Link href="/" className="btn btn-orange">Sign in to chat</Link>
        )}
      </div>
    </main>
  );
}
