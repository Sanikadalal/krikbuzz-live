import type { Server } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import { ballsSince, lastSeq, type BallMessage } from './balls.js';
import { scoreboardFor } from './state.js';

type Msg = Record<string, any> & { type: string; seq?: number };

interface Client {
  ws: WebSocket;
  matchId: string;
  /** Highest ball seq already delivered to this socket. Live balls at or below it are dropped. */
  lastSeq: number;
  /** While true, live messages wait in `queue` so replayed balls always go out first. */
  replaying: boolean;
  queue: Msg[];
  alive: boolean;
}

const REPLAY_PAGE = 1000;
const MAX_BUFFERED = 1_000_000; // a socket this far behind is dropped; it can reconnect with its last seq

export class Hub {
  private rooms = new Map<string, Set<Client>>();
  private wss?: WebSocketServer;

  attach(server: Server): void {
    this.wss = new WebSocketServer({ server, path: '/ws' });
    this.wss.on('connection', (ws, req) => void this.onConnect(ws, req.url ?? ''));
    setInterval(() => this.heartbeat(), 25_000).unref();
  }

  count(matchId: string): number {
    return this.rooms.get(matchId)?.size ?? 0;
  }

  /** Send to every fan of the match. Ball messages are the only ones carrying a seq. */
  broadcast(matchId: string, msg: Msg): void {
    const room = this.rooms.get(matchId);
    if (!room) return;
    const text = JSON.stringify(msg);
    for (const c of room) {
      if (c.replaying) c.queue.push(msg);
      else this.send(c, msg, text);
    }
  }

  private send(c: Client, msg: Msg, text = JSON.stringify(msg)): void {
    if (c.ws.readyState !== WebSocket.OPEN) return;
    if (msg.type === 'ball') {
      if ((msg.seq as number) <= c.lastSeq) return; // already replayed, never send twice
      c.lastSeq = msg.seq as number;
    }
    if (c.ws.bufferedAmount > MAX_BUFFERED) {
      c.ws.terminate();
      return;
    }
    c.ws.send(text);
  }

  /**
   * How a reconnecting fan gets the balls they missed (walkthrough answer 1):
   * the client sends the last seq it saw as ?since=. We join the room first and queue anything
   * live, then read every stored ball after that seq in pages and send them in order, then
   * flush the queue, skipping seqs already sent. Replay first, live second, no gap, no repeat.
   */
  private async onConnect(ws: WebSocket, url: string): Promise<void> {
    const params = new URL(url, 'http://x').searchParams;
    const matchId = params.get('matchId') ?? '';
    if (!matchId) return void ws.close(4400, 'matchId required');
    const sinceRaw = params.get('since');
    const head = await lastSeq(matchId).catch(() => 0);
    const since = sinceRaw === null ? head : Math.max(0, Math.floor(Number(sinceRaw)) || 0);

    const c: Client = { ws, matchId, lastSeq: since, replaying: true, queue: [], alive: true };
    let room = this.rooms.get(matchId);
    if (!room) this.rooms.set(matchId, (room = new Set()));
    room.add(c);
    ws.on('pong', () => (c.alive = true));
    ws.on('message', () => {}); // read-only socket: fans write through the REST API
    const drop = () => {
      room!.delete(c);
      if (!room!.size) this.rooms.delete(matchId);
    };
    ws.on('close', drop);
    ws.on('error', drop);

    try {
      ws.send(JSON.stringify({ type: 'hello', matchId, since, head }));
      for (;;) {
        const page: BallMessage[] = await ballsSince(matchId, c.lastSeq, REPLAY_PAGE);
        for (const m of page) this.send(c, m);
        if (page.length < REPLAY_PAGE) break;
      }
      c.replaying = false;
      // Messages queued while replaying; ball filtering by seq happens inside send().
      for (const m of c.queue.splice(0)) this.send(c, m);
      const board = await scoreboardFor(matchId);
      if (board) this.send(c, { type: 'score', ...board });
    } catch (e) {
      console.error('ws connect failed', e);
      ws.close(1011, 'replay failed');
    }
  }

  private heartbeat(): void {
    for (const room of this.rooms.values()) {
      for (const c of room) {
        if (!c.alive) c.ws.terminate();
        else {
          c.alive = false;
          c.ws.ping();
        }
      }
    }
  }
}

export const hub = new Hub();
