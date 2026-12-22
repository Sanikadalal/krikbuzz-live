import { pool, q } from './db.js';
import type { Scoreboard } from './scoreboard.js';

export const BUCKETS = ['0-5', '6-10', '11+'] as const;
export type Bucket = (typeof BUCKETS)[number];

export const bucketOf = (runs: number): Bucket => (runs <= 5 ? '0-5' : runs <= 10 ? '6-10' : '11+');

/** 10 for the right bucket, 3 for a neighbouring one, 0 otherwise. */
export function scorePrediction(picked: Bucket, actualRuns: number): number {
  const d = Math.abs(BUCKETS.indexOf(picked) - BUCKETS.indexOf(bucketOf(actualRuns)));
  return d === 0 ? 10 : d === 1 ? 3 : 0;
}

/**
 * The one over fans may call right now: the over after the last ball bowled.
 * Between innings or games it points at over 1 of whatever comes next.
 */
export function openOver(board: Scoreboard): { game: number; innings: number; over: number } | null {
  if (board.complete) return { game: board.game + 1, innings: 1, over: 1 };
  if (board.predictOver === null) return board.innings === 1 ? { game: board.game, innings: 2, over: 1 } : null;
  if (board.legalBalls === 0 && board.lastSeq === 0) return { game: board.game, innings: board.innings, over: 1 };
  return { game: board.game, innings: board.innings, over: board.predictOver };
}

export type PredictResult =
  | { ok: true; prediction: { innings: number; over: number; bucket: Bucket; game: number } }
  | { ok: false; status: number; code: string; message: string };

export async function placePrediction(
  userId: number, matchId: string, board: Scoreboard, innings: number, over: number, bucket: Bucket,
): Promise<PredictResult> {
  const open = openOver(board);
  if (!open || innings !== open.innings || over !== open.over) {
    // A call is locked the moment the over's first ball is bowled; anything else is not open yet.
    const started = open === null || innings < open.innings || (innings === open.innings && over < open.over);
    return {
      ok: false, status: 409, code: started ? 'locked' : 'not_open',
      message: started ? 'That over has started, so the call is locked.' : 'Only the next over can be called.',
    };
  }
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    await c.query('SELECT pg_advisory_xact_lock(hashtext($1))', [matchId]);
    // Re-check under the lock: the first ball may have landed since the board was read.
    const { rows: bowled } = await c.query(
      'SELECT 1 FROM balls WHERE match_id=$1 AND game=$2 AND innings=$3 AND over=$4 LIMIT 1',
      [matchId, open.game, innings, over],
    );
    if (bowled.length) {
      await c.query('ROLLBACK');
      return { ok: false, status: 409, code: 'locked', message: 'That over has started, so the call is locked.' };
    }
    const ins = await c.query(
      `INSERT INTO predictions (user_id, match_id, game, innings, over, bucket) VALUES ($1,$2,$3,$4,$5,$6)
       ON CONFLICT (user_id, match_id, game, innings, over) DO NOTHING RETURNING id`,
      [userId, matchId, open.game, innings, over, bucket],
    );
    if (!ins.rowCount) {
      await c.query('ROLLBACK');
      return { ok: false, status: 409, code: 'already_predicted', message: 'You already called this over.' };
    }
    await c.query('COMMIT');
    return { ok: true, prediction: { innings, over, bucket, game: open.game } };
  } catch (e) {
    await c.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}

/** Score every open call for an over from the stored balls, in one statement. */
export async function settleOver(matchId: string, game: number, innings: number, over: number): Promise<number> {
  const { rows } = await q(
    `SELECT COALESCE(SUM(bat_runs + extra_runs), 0)::int AS runs FROM balls
      WHERE match_id=$1 AND game=$2 AND innings=$3 AND over=$4`,
    [matchId, game, innings, over],
  );
  const actual: number = rows[0].runs;
  const res = await q(
    `UPDATE predictions SET actual = $5, settled_at = now(), points = CASE
        WHEN bucket = $6 THEN 10
        WHEN (bucket = '0-5' AND $6 = '6-10') OR (bucket = '6-10' AND $6 IN ('0-5','11+')) OR (bucket = '11+' AND $6 = '6-10') THEN 3
        ELSE 0 END
      WHERE match_id=$1 AND game=$2 AND innings=$3 AND over=$4 AND settled_at IS NULL`,
    [matchId, game, innings, over, actual, bucketOf(actual)],
  );
  return res.rowCount ?? 0;
}

/** When an innings ends early, calls for overs that will never be bowled score nothing. */
export async function voidRemaining(matchId: string, game: number, innings: number, afterOver: number): Promise<void> {
  await q(
    `UPDATE predictions SET points = 0, settled_at = now()
      WHERE match_id=$1 AND game=$2 AND innings=$3 AND over > $4 AND settled_at IS NULL`,
    [matchId, game, innings, afterOver],
  );
}

export interface LeaderRow {
  rank: number;
  userId: number;
  name: string;
  points: number;
  calls: number;
  exact: number;
}

export async function leaderboard(matchId: string, limit = 50): Promise<LeaderRow[]> {
  const { rows } = await q(
    `SELECT u.id, u.name, COALESCE(SUM(p.points), 0)::int AS points, COUNT(p.id)::int AS calls,
            COUNT(*) FILTER (WHERE p.points = 10)::int AS exact
       FROM predictions p JOIN users u ON u.id = p.user_id
      WHERE p.match_id = $1
      GROUP BY u.id, u.name
      ORDER BY points DESC, exact DESC, u.name ASC
      LIMIT $2`,
    [matchId, limit],
  );
  let rank = 0, prev = -1, shown = 0;
  return rows.map((r) => {
    shown++;
    if (r.points !== prev) { rank = shown; prev = r.points; }
    return { rank, userId: r.id, name: r.name, points: r.points, calls: r.calls, exact: r.exact };
  });
}
