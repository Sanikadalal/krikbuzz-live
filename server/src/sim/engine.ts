import type { Ball, Dismissal, DismissalKind, ExtraType, MatchRow } from '../types.js';
import { TEAMS, battingTeam, surname } from '../teams.js';
import { MAX_OVERS, computeScoreboard } from '../scoreboard.js';

export type Rng = () => number;
export type BallInput = Omit<Ball, 'seq' | 'matchId' | 'createdAt'>;

function weighted<T>(items: Array<[T, number]>, rng: Rng): T {
  const total = items.reduce((s, [, w]) => s + w, 0);
  let x = rng() * total;
  for (const [v, w] of items) {
    if ((x -= w) < 0) return v;
  }
  return items[items.length - 1]![0];
}

const between = (rng: Rng, lo: number, hi: number): number => lo + rng() * (hi - lo);

/**
 * Decide the next delivery from the stored balls alone. The simulator keeps no state of its
 * own, so a restart (or a second deploy) picks up exactly where the table left off.
 * After the second innings ends, the next call starts a fresh game, so the demo never stops.
 */
export function nextBall(balls: Ball[], match: MatchRow, rng: Rng = Math.random, newGame = false): BallInput {
  const board = computeScoreboard(balls, match);
  const lastCard = board.innings_cards[board.innings_cards.length - 1];

  let game = board.game;
  let innings = board.innings;
  let fresh = balls.length === 0;
  if (!fresh && (board.complete || newGame)) {
    game += 1;
    innings = 1;
    fresh = true;
  } else if (!fresh && lastCard?.ended) {
    innings += 1;
    fresh = true;
  }

  const batCode = battingTeam(match.batFirst, match.homeCode, match.awayCode, innings);
  const bowlCode = batCode === match.homeCode ? match.awayCode : match.homeCode;
  const bat = TEAMS[batCode]!;
  const bowl = TEAMS[bowlCode]!;

  const legalBefore = fresh ? 0 : board.legalBalls;
  const wickets = fresh ? 0 : board.wickets;
  const striker = fresh ? bat.batters[0]! : board.striker!;
  const nonStriker = fresh ? bat.batters[1]! : board.nonStriker!;
  const over = Math.floor(legalBefore / 6) + 1;
  const bowler = bowl.bowlers[(over - 1) % bowl.bowlers.length]!;

  // Chase pressure nudges the odds so the demo has drama instead of a coin flip.
  let aggression = over <= 6 ? 1.15 : over >= 16 ? 1.3 : 1;
  if (!fresh && innings === 2 && board.requiredRate !== null) {
    if (board.requiredRate > 11) aggression += 0.35;
    else if (board.requiredRate < 6) aggression -= 0.2;
  }
  if (wickets >= 7) aggression -= 0.2;

  const base = {
    game, innings, over, striker, nonStriker, bowler,
    batRuns: 0, extraType: null as ExtraType, extraRuns: 0, legal: true,
    wicket: false, dismissal: null as Dismissal | null, shotAngle: 0, shotDist: 0.15,
  };

  const roll = rng();
  if (roll < 0.035) {
    return { ...base, legal: false, extraType: 'wd', extraRuns: 1, shotAngle: 110, shotDist: 0.25 };
  }
  if (roll < 0.047) {
    const batRuns = weighted<number>([[0, 5], [1, 4], [2, 1], [4, 2], [6, 1]], rng);
    return { ...base, legal: false, extraType: 'nb', extraRuns: 1, batRuns, ...shot(batRuns, rng) };
  }
  if (roll < 0.062) {
    return { ...base, extraType: 'lb', extraRuns: 1, shotAngle: Math.round(between(rng, 150, 210)), shotDist: 0.4 };
  }

  const outcome = weighted<string>([
    ['0', 34 / aggression], ['1', 31], ['2', 8], ['3', 1],
    ['4', 10 * aggression], ['6', 5 * aggression], ['W', 4.2 * aggression],
  ], rng);

  if (outcome === 'W') {
    const kind = weighted<DismissalKind>([['caught', 48], ['bowled', 28], ['lbw', 14], ['run out', 7], ['stumped', 3]], rng);
    const dismissal = makeDismissal(kind, striker, nonStriker, bowler, bowl.fielders, bowl.keeper, rng);
    const batRuns = kind === 'run out' ? (rng() < 0.5 ? 0 : 1) : 0;
    const dist = kind === 'caught' ? between(rng, 0.55, 0.95) : 0.12;
    return {
      ...base, batRuns, wicket: true, dismissal,
      shotAngle: kind === 'caught' ? Math.round(between(rng, 0, 360)) : 90, shotDist: Number(dist.toFixed(2)),
    };
  }

  const batRuns = Number(outcome);
  return { ...base, batRuns, ...shot(batRuns, rng) };
}

function shot(runs: number, rng: Rng): { shotAngle: number; shotDist: number } {
  const dist =
    runs === 6 ? between(rng, 1.02, 1.1) : runs === 4 ? between(rng, 0.96, 1) :
    runs === 3 ? between(rng, 0.8, 0.95) : runs === 2 ? between(rng, 0.55, 0.85) :
    runs === 1 ? between(rng, 0.35, 0.6) : between(rng, 0.1, 0.3);
  return { shotAngle: Math.round(between(rng, 0, 360)), shotDist: Number(dist.toFixed(2)) };
}

function makeDismissal(
  kind: DismissalKind, striker: string, non: string, bowler: string, fielders: string[], keeper: string, rng: Rng,
): Dismissal {
  const pool = [...fielders, keeper].filter((f) => f !== bowler);
  const fielder = pool[Math.floor(rng() * pool.length)]!;
  const b = surname(bowler);
  switch (kind) {
    case 'bowled': return { kind, batter: striker, text: `b ${b}` };
    case 'lbw': return { kind, batter: striker, text: `lbw b ${b}` };
    case 'stumped': return { kind, batter: striker, fielder: keeper, text: `st ${surname(keeper)} b ${b}` };
    case 'run out': {
      const batter = rng() < 0.75 ? striker : non;
      return { kind, batter, fielder, text: `run out (${surname(fielder)})` };
    }
    default:
      return rng() < 0.06
        ? { kind, batter: striker, fielder: bowler, text: `c and b ${b}` }
        : { kind, batter: striker, fielder, text: `c ${surname(fielder)} b ${b}` };
  }
}

export { MAX_OVERS };
