import { pool, q } from './db.js';
import type { Ball, MatchRow } from './types.js';
import type { BallInput } from './sim/engine.js';
import { token, totalRuns } from './scoreboard.js';

const BALL_COLS = `b.match_id, b.seq, b.game, b.innings, b.over, b.legal, b.striker, b.non_striker, b.bowler,
  b.bat_runs, b.extra_type, b.extra_runs, b.wicket, b.dismissal, b.shot_angle, b.shot_dist, b.created_at`;

export function rowToBall(r: any): Ball {
  return {
    matchId: r.match_id, seq: r.seq, game: r.game, innings: r.innings, over: r.over, legal: r.legal,
    striker: r.striker, nonStriker: r.non_striker, bowler: r.bowler, batRuns: r.bat_runs,
    extraType: r.extra_type, extraRuns: r.extra_runs, wicket: r.wicket, dismissal: r.dismissal,
    shotAngle: r.shot_angle, shotDist: r.shot_dist, createdAt: new Date(r.created_at).toISOString(),
  };
}

export function rowToMatch(r: any): MatchRow {
  return {
    id: r.id, homeCode: r.home_code, awayCode: r.away_code, batFirst: r.bat_first, status: r.status,
    startsAt: r.starts_at ? new Date(r.starts_at).toISOString() : null, resultText: r.result_text,
  };
}

export async function getMatch(id: string): Promise<MatchRow | null> {
  const { rows } = await q('SELECT * FROM matches WHERE id = $1', [id]);
  return rows[0] ? rowToMatch(rows[0]) : null;
}

/** Wire format for one delivery. This is the JSON every fan receives with type "ball". */
export interface BallMessage {
  type: 'ball';
  matchId: string;
  seq: number;
  game: number;
  innings: number;
  over: number;
  at: string;
  legal: boolean;
  striker: string;
  nonStriker: string;
  bowler: string;
  runs: number;
  extraType: string | null;
  extras: number;
  total: number;
  wicket: boolean;
  dismissal: Ball['dismissal'];
  v: string;
  shot: { angle: number; dist: number };
  commentary: string;
  commentarySource: string;
  ts: string;
}

export function toMessage(b: Ball, legalBefore: number, commentary: string, source: string): BallMessage {
  return {
    type: 'ball', matchId: b.matchId, seq: b.seq, game: b.game, innings: b.innings, over: b.over,
    at: `${Math.floor(legalBefore / 6)}.${(legalBefore % 6) + 1}`, legal: b.legal,
    striker: b.striker, nonStriker: b.nonStriker, bowler: b.bowler, runs: b.batRuns,
    extraType: b.extraType, extras: b.extraRuns, total: totalRuns(b), wicket: b.wicket,
    dismissal: b.dismissal, v: token(b), shot: { angle: b.shotAngle, dist: b.shotDist },
    commentary, commentarySource: source, ts: b.createdAt,
  };
}

/**
 * Append one delivery. The per-match sequence is allocated inside a transaction guarded by an
 * advisory lock, so two writers can never produce a duplicate or a gap.
 */
export async function appendBall(
  matchId: string, input: BallInput, plainLine: string,
): Promise<{ ball: Ball; legalBefore: number }> {
  // One statement, so one round trip to the database (the API and Postgres can be far apart).
  // A single statement is its own transaction: the xact lock is held until it commits, the ball and
  // its plain commentary line land together, and the (match_id, seq) key rejects any duplicate seq.
  const { rows } = await q(
    `WITH lock AS (SELECT pg_advisory_xact_lock(hashtext($1::text))),
          next AS (SELECT COALESCE(MAX(seq), 0) + 1 AS seq FROM balls, lock WHERE match_id = $1),
          lb AS (SELECT COUNT(*)::int AS n FROM balls, lock
                  WHERE match_id = $1 AND game = $2 AND innings = $3 AND legal),
          ins AS (
            INSERT INTO balls (match_id, seq, game, innings, over, legal, striker, non_striker, bowler, bat_runs,
                               extra_type, extra_runs, wicket, dismissal, shot_angle, shot_dist)
            SELECT $1, next.seq, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15 FROM next
            RETURNING *),
          com AS (INSERT INTO commentary (match_id, seq, text, source) SELECT $1, seq, $16, 'plain' FROM ins)
     SELECT ins.*, lb.n AS legal_before FROM ins, lb`,
    [matchId, input.game, input.innings, input.over, input.legal, input.striker, input.nonStriker,
      input.bowler, input.batRuns, input.extraType, input.extraRuns, input.wicket,
      input.dismissal ? JSON.stringify(input.dismissal) : null, input.shotAngle, input.shotDist, plainLine],
  );
  return { ball: rowToBall(rows[0]), legalBefore: rows[0].legal_before };
}

/** All balls of the latest game, oldest first. Everything the scoreboard needs. */
export async function currentGameBalls(matchId: string): Promise<Ball[]> {
  const { rows } = await q(
    `SELECT ${BALL_COLS} FROM balls b
      WHERE b.match_id = $1 AND b.game = (SELECT MAX(game) FROM balls WHERE match_id = $1)
      ORDER BY b.seq`,
    [matchId],
  );
  return rows.map(rowToBall);
}

/** Every ball after `since`, oldest first, ready to send. This is the replay source. */
export async function ballsSince(matchId: string, since: number, limit: number): Promise<BallMessage[]> {
  // legal_before is a window over the innings, so it must be computed before the seq filter.
  const { rows } = await q(
    `SELECT * FROM (
       SELECT ${BALL_COLS}, c.text AS c_text, c.source AS c_source,
         COUNT(*) FILTER (WHERE b.legal) OVER (
           PARTITION BY b.game, b.innings ORDER BY b.seq ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING
         )::int AS legal_before
       FROM balls b LEFT JOIN commentary c ON c.match_id = b.match_id AND c.seq = b.seq
       WHERE b.match_id = $1 AND b.seq > ($2::int - 1000)
     ) x WHERE seq > $2 ORDER BY seq LIMIT $3`,
    [matchId, since, limit],
  );
  return rows.map((r) => toMessage(rowToBall(r), r.legal_before ?? 0, r.c_text ?? '', r.c_source ?? 'plain'));
}

export async function lastSeq(matchId: string): Promise<number> {
  const { rows } = await q('SELECT COALESCE(MAX(seq), 0)::int AS seq FROM balls WHERE match_id = $1', [matchId]);
  return rows[0].seq;
}
