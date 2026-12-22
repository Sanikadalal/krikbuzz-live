import { q } from './db.js';
import { toMessage, currentGameBalls, getMatch } from './balls.js';
import { hub } from './hub.js';
import { computeScoreboard } from './scoreboard.js';
import { leaderboard, settleOver, voidRemaining } from './predictions.js';
import { upgradeCommentary } from './ai/commentary.js';
import { recordFanout } from './metrics.js';
import type { Ball } from './types.js';

const KEEP_GAMES = Number(process.env.KEEP_GAMES ?? 12);

/**
 * Everything that happens after a delivery is stored, in latency order:
 *  1. fan out the ball (the one thing that must reach fans within a second),
 *  2. fan out the recomputed score,
 *  3. settle predictions if an over or innings finished,
 *  4. start the AI commentary without awaiting it.
 */
export async function publishBall(ball: Ball, legalBefore: number, plain: string, bornAt = Date.now()): Promise<void> {
  const matchId = ball.matchId;
  const msg = toMessage(ball, legalBefore, plain, 'plain');
  hub.broadcast(matchId, msg);
  recordFanout(Date.now() - bornAt);

  // 4 first in code order only so the promise starts; it is never awaited here.
  void upgradeCommentary(ball, msg.at, (text, source) =>
    hub.broadcast(matchId, { type: 'commentary', seq: ball.seq, text, source }),
  ).catch(() => {});

  const match = await getMatch(matchId);
  if (!match) return;
  const board = computeScoreboard(await currentGameBalls(matchId), match);
  hub.broadcast(matchId, { type: 'score', ...board });

  const legalAfter = legalBefore + (ball.legal ? 1 : 0);
  const overDone = ball.legal && legalAfter % 6 === 0;
  const card = board.innings_cards[board.innings_cards.length - 1]!;
  let changed = 0;
  if (overDone || card.ended) {
    changed += await settleOver(matchId, ball.game, ball.innings, ball.over);
    if (card.ended) await voidRemaining(matchId, ball.game, ball.innings, ball.over);
  }
  if (changed) hub.broadcast(matchId, { type: 'leaderboard', leaderboard: await leaderboard(matchId, 20) });

  if (board.complete) {
    await q('UPDATE matches SET result_text = $2 WHERE id = $1', [matchId, board.result]);
    await prune(matchId, ball.game);
  }
}

/** The demo plays forever, so old games are dropped to keep a free-tier database small. */
async function prune(matchId: string, game: number): Promise<void> {
  const cutoff = game - KEEP_GAMES;
  if (cutoff < 1) return;
  await q(
    `DELETE FROM commentary c USING (SELECT MIN(seq) AS s FROM balls WHERE match_id = $1 AND game > $2) m
      WHERE c.match_id = $1 AND c.seq < m.s`,
    [matchId, cutoff],
  );
  await q('DELETE FROM balls WHERE match_id = $1 AND game <= $2', [matchId, cutoff]);
}
