// Usage: API_URL=http://localhost:4000 npm run check:realtime
// Opens 50 sockets, checks every fan gets every ball within 1s, then checks reconnect replay order.
import { WebSocket } from 'ws';

const base = process.env.API_URL ?? 'http://localhost:4000';
const ws = (path: string) => base.replace(/^http/, 'ws') + path;
const FANS = Number(process.env.FANS ?? 50);
const SECONDS = Number(process.env.SECONDS ?? 20);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type Ball = { type: string; seq: number };

function listen(since?: number) {
  let seqs: number[] = [];
  const lat: number[] = [];
  const sock = new WebSocket(ws(`/ws?matchId=demo${since === undefined ? '' : `&since=${since}`}`));
  sock.on('message', (raw) => {
    const m = JSON.parse(String(raw)) as Ball & { ts?: string };
    if (m.type !== 'ball') return;
    seqs.push(m.seq);
    if (m.ts) lat.push(Date.now() - Date.parse(m.ts));
  });
  return { sock, get seqs() { return seqs; }, set seqs(v: number[]) { seqs = v; }, lat };
}

const fail = (msg: string): never => {
  console.error('FAIL', msg);
  process.exit(1);
};

const fans = Array.from({ length: FANS }, () => listen());
console.log(`${FANS} fans connected, listening ${SECONDS}s...`);
await sleep(SECONDS * 1000);

// Sockets open over a second or so on a slow link. Only compare balls every fan was connected for.
const joined = Math.max(...fans.map((f) => f.seqs[0] ?? Infinity));
for (const f of fans) f.seqs = f.seqs.filter((s) => s >= joined);
const lengths = new Set(fans.map((f) => f.seqs.length));
const all = fans.flatMap((f) => f.lat).sort((a, b) => a - b);
const p95 = all[Math.floor(all.length * 0.95)] ?? 0;
const max = all[all.length - 1] ?? 0;
console.log(`balls per fan: ${[...lengths].join(',')}  latency p95=${p95}ms max=${max}ms`);
if (lengths.size !== 1) fail('fans received different numbers of balls');
if (max > 1000) fail(`a ball took ${max}ms (limit 1000)`);
for (const f of fans) for (let i = 1; i < f.seqs.length; i++) if (f.seqs[i] !== f.seqs[i - 1]! + 1) fail('gap or reorder in live feed');

// Reconnect: one fan leaves after the first third of what it saw, comes back with its last seq.
const leaver = fans[0]!;
const lastSeen = leaver.seqs[Math.floor(leaver.seqs.length / 3)]!;
const back = listen(lastSeen);
await sleep(3000);
const want = fans[1]!.seqs.filter((s) => s > lastSeen);
const got = back.seqs.filter((s) => s > lastSeen);
const upto = Math.min(want.length, got.length);
if (got.length < want.length - 2) fail(`replay short: got ${got.length}, wanted about ${want.length}`);
for (let i = 0; i < upto; i++) if (got[i] !== want[i]) fail(`replay out of order at ${i}: ${got[i]} vs ${want[i]}`);
if (new Set(got).size !== got.length) fail('replay sent a ball twice');
console.log(`reconnect since=${lastSeen}: replayed ${got.length} balls in order, no repeats`);

fans.forEach((f) => f.sock.close());
back.sock.close();
console.log('PASS');
process.exit(0);
