'use client';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { api } from './api';
import { WS_URL } from './config';
import type { BallMsg, ChatMsg, LeaderRow, Scoreboard } from './types';

export type Connection = 'connecting' | 'live' | 'reconnecting';

export interface CatchUp {
  before: Scoreboard | null;
  balls: BallMsg[];
}

interface LiveCtx {
  matchId: string;
  connection: Connection;
  retryIn: number;
  score: Scoreboard | null;
  balls: BallMsg[];
  chat: ChatMsg[];
  leaderboard: LeaderRow[];
  catchUp: CatchUp | null;
  dismissCatchUp: () => void;
  loaded: boolean;
  failed: boolean;
  reload: () => void;
  retryNow: () => void;
}

const Ctx = createContext<LiveCtx | null>(null);
const KEEP = 120;

/**
 * One socket per match page tree. It remembers the last ball seq it saw; after any drop it
 * reconnects with ?since=<seq> and the server replays every missed ball in order before live ones.
 * The overlay shown to the fan (CatchUp) is built from those replayed balls.
 */
export function LiveProvider({ matchId, children }: { matchId: string; children: ReactNode }) {
  const [connection, setConnection] = useState<Connection>('connecting');
  const [retryIn, setRetryIn] = useState(0);
  const [score, setScore] = useState<Scoreboard | null>(null);
  const [balls, setBalls] = useState<BallMsg[]>([]);
  const [chat, setChat] = useState<ChatMsg[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderRow[]>([]);
  const [catchUp, setCatchUp] = useState<CatchUp | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [nonce, setNonce] = useState(0);

  const lastSeq = useRef(0);
  const scoreRef = useRef<Scoreboard | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const retryNowRef = useRef<() => void>(() => {});

  const addBalls = useCallback((incoming: BallMsg[]) => {
    setBalls((cur) => {
      const have = new Set(cur.map((b) => b.seq));
      const next = [...cur, ...incoming.filter((b) => !have.has(b.seq))].sort((a, b) => a.seq - b.seq);
      return next.slice(-KEEP);
    });
  }, []);

  useEffect(() => {
    let closed = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let tick: ReturnType<typeof setInterval> | undefined;
    let attempt = 0;
    let firstConnect = true;
    let replaying: BallMsg[] | null = null;
    let beforeDrop: Scoreboard | null = null;

    async function bootstrap(): Promise<boolean> {
      const [sb, lb, ch] = await Promise.all([
        api<Scoreboard>(`/matches/${matchId}/scoreboard`),
        api<{ leaderboard: LeaderRow[] }>(`/matches/${matchId}/leaderboard`),
        api<{ messages: ChatMsg[] }>(`/matches/${matchId}/chat`),
      ]);
      if (!sb.ok) return false;
      scoreRef.current = sb.data;
      setScore(sb.data);
      if (lb.ok) setLeaderboard(lb.data.leaderboard);
      if (ch.ok) setChat(ch.data.messages);
      // The screen can draw from the scoreboard alone. The socket replays anything after this seq,
      // and the older balls for the feed load in the background, merged by seq so order never breaks.
      lastSeq.current = sb.data.lastSeq;
      const from = Math.max(0, sb.data.lastSeq - 40);
      void api<{ balls: BallMsg[] }>(`/matches/${matchId}/balls?since=${from}&limit=40`).then((recent) => {
        if (!closed && recent.ok) addBalls(recent.data.balls);
      });
      return true;
    }

    function connect() {
      if (closed) return;
      const since = lastSeq.current;
      const ws = new WebSocket(`${WS_URL}/ws?matchId=${encodeURIComponent(matchId)}&since=${since}`);
      wsRef.current = ws;
      setConnection(firstConnect ? 'connecting' : 'reconnecting');

      ws.onopen = () => { attempt = 0; };
      ws.onmessage = (ev) => {
        const m = JSON.parse(ev.data);
        switch (m.type) {
          case 'hello':
            // Everything until the next score message is replay of what we missed.
            replaying = [];
            break;
          case 'ball': {
            if (m.seq <= lastSeq.current) break;
            lastSeq.current = m.seq;
            addBalls([m]);
            replaying?.push(m);
            // Live wickets only, never the replay after a reconnect, and only when the tab is in the background.
            if (!replaying && m.v === 'W' && document.hidden && 'Notification' in window && Notification.permission === 'granted') {
              new Notification('Wicket!', { body: m.commentary, tag: `w${m.seq}` });
            }
            break;
          }
          case 'score':
            if (m.lastSeq >= (scoreRef.current?.lastSeq ?? 0)) {
              scoreRef.current = m;
              setScore(m);
            }
            if (replaying) {
              const missed = replaying;
              replaying = null;
              if (!firstConnect && missed.length > 0) setCatchUp({ before: beforeDrop, balls: missed });
              firstConnect = false;
              setConnection('live');
              setRetryIn(0);
            }
            break;
          case 'commentary':
            setBalls((cur) => cur.map((b) => (b.seq === m.seq ? { ...b, commentary: m.text, commentarySource: m.source } : b)));
            break;
          case 'chat':
            setChat((cur) => (cur.some((c) => c.id === m.message.id) ? cur : [...cur, m.message].slice(-60)));
            break;
          case 'leaderboard':
            setLeaderboard(m.leaderboard);
            break;
        }
      };
      ws.onclose = () => {
        if (closed) return;
        beforeDrop = scoreRef.current;
        replaying = null;
        setConnection('reconnecting');
        const wait = Math.min(8, 2 ** attempt++);
        let left = wait;
        setRetryIn(left);
        clearInterval(tick);
        tick = setInterval(() => setRetryIn(--left > 0 ? left : 0), 1000);
        timer = setTimeout(() => { clearInterval(tick); connect(); }, wait * 1000);
      };
      ws.onerror = () => ws.close();
    }

    retryNowRef.current = () => {
      if (wsRef.current && wsRef.current.readyState <= WebSocket.OPEN) return;
      clearTimeout(timer);
      clearInterval(tick);
      connect();
    };

    // A phone that slept or lost signal reconnects the moment it can, not after the backoff.
    const wake = () => { if (document.visibilityState === 'visible') retryNowRef.current(); };
    window.addEventListener('online', wake);
    document.addEventListener('visibilitychange', wake);

    setLoaded(false);
    setFailed(false);
    bootstrap().then((ok) => {
      if (closed) return;
      setLoaded(true);
      if (!ok) { setFailed(true); return; }
      connect();
    });

    return () => {
      closed = true;
      clearTimeout(timer);
      clearInterval(tick);
      window.removeEventListener('online', wake);
      document.removeEventListener('visibilitychange', wake);
      wsRef.current?.close();
    };
  }, [matchId, nonce, addBalls]);

  const value = useMemo<LiveCtx>(() => ({
    matchId, connection, retryIn, score, balls, chat, leaderboard, catchUp, loaded, failed,
    dismissCatchUp: () => setCatchUp(null),
    reload: () => setNonce((n) => n + 1),
    retryNow: () => retryNowRef.current(),
  }), [matchId, connection, retryIn, score, balls, chat, leaderboard, catchUp, loaded, failed]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useLive(): LiveCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error('useLive outside LiveProvider');
  return c;
}
