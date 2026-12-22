import pg from 'pg';
import { config } from '../config.js';
import { q } from '../db.js';
import { appendBall, currentGameBalls, getMatch } from '../balls.js';
import { plainLine } from '../commentary.js';
import { publishBall } from '../pipeline.js';
import { nextBall } from './engine.js';

// One advisory lock decides which process is the simulator, so a second instance (or an
// overlapping deploy) never double-bowls.
const LEADER_LOCK = 7_340_001;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export interface SimState {
  paused: boolean;
  intervalMs: number;
  restartRequested: boolean;
}

export async function getSimState(matchId: string): Promise<SimState> {
  const { rows } = await q('SELECT paused, interval_ms, restart_requested FROM sim_state WHERE match_id = $1', [matchId]);
  const r = rows[0];
  return r
    ? { paused: r.paused, intervalMs: r.interval_ms, restartRequested: r.restart_requested }
    : { paused: false, intervalMs: config.sim.defaultIntervalMs, restartRequested: false };
}

export async function updateSimState(matchId: string, patch: Partial<SimState>): Promise<SimState> {
  const cur = await getSimState(matchId);
  const next = { ...cur, ...patch };
  await q(
    `INSERT INTO sim_state (match_id, paused, interval_ms, restart_requested) VALUES ($1,$2,$3,$4)
     ON CONFLICT (match_id) DO UPDATE SET paused=$2, interval_ms=$3, restart_requested=$4`,
    [matchId, next.paused, next.intervalMs, next.restartRequested],
  );
  return next;
}

/** Bowl exactly one delivery: derive from stored balls, store, then publish. */
export async function bowlOne(matchId: string): Promise<void> {
  const match = await getMatch(matchId);
  if (!match) return;
  const state = await getSimState(matchId);
  const balls = await currentGameBalls(matchId);
  const input = nextBall(balls, match, Math.random, state.restartRequested);
  if (state.restartRequested) await updateSimState(matchId, { restartRequested: false });
  // The plain line is stored with the ball in the same transaction, so every ball has commentary.
  const bornAt = Date.now();
  const draft = { ...input, seq: 0, matchId, createdAt: '' };
  const { ball, legalBefore } = await appendBall(matchId, input, plainLine(draft));
  await publishBall(ball, legalBefore, plainLine(ball), bornAt);
}

/**
 * The always-live loop. It runs on its own timer, never inside a request, and keeps no state
 * of its own: every tick re-reads the stored balls. A restart resumes the match mid-over.
 */
export function startSimulator(matchId: string): () => void {
  let stopped = false;

  (async () => {
    // A restart always resumes bowling, whatever an admin left behind.
    await updateSimState(matchId, { paused: false }).catch(() => {});
    while (!stopped) {
      const lock = new pg.Client({ connectionString: config.databaseUrl });
      let lost = false;
      try {
        await lock.connect();
        lock.on('error', () => (lost = true));
        lock.on('end', () => (lost = true));
        const { rows } = await lock.query('SELECT pg_try_advisory_lock($1) AS got', [LEADER_LOCK]);
        if (!rows[0].got) {
          await lock.end().catch(() => {});
          await sleep(5000);
          continue;
        }
        console.log('simulator: leader, bowling');
        while (!stopped && !lost) {
          const started = Date.now();
          try {
            const state = await getSimState(matchId);
            if (!state.paused) await bowlOne(matchId);
            await sleep(Math.max(0, state.intervalMs - (Date.now() - started)));
          } catch (e) {
            console.error('simulator tick failed', e);
            await sleep(1000);
          }
        }
      } catch (e) {
        console.error('simulator lock failed', e);
        await sleep(2000);
      } finally {
        await lock.end().catch(() => {});
      }
    }
  })();

  return () => {
    stopped = true;
  };
}
