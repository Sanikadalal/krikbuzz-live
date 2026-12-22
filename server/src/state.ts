import { currentGameBalls, getMatch } from './balls.js';
import { computeScoreboard, type Scoreboard } from './scoreboard.js';

/** Scoreboard for a match, always recomputed from the stored balls. */
export async function scoreboardFor(matchId: string): Promise<Scoreboard | null> {
  const match = await getMatch(matchId);
  if (!match) return null;
  return computeScoreboard(await currentGameBalls(matchId), match);
}
