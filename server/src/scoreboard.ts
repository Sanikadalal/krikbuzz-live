import type { Ball, MatchRow } from './types.js';
import { TEAMS, battingTeam, surname } from './teams.js';

// The scoreboard is a pure function of stored balls. Nothing here is a running counter:
// restart the server, replay the rows, get the same numbers.

export const MAX_OVERS = 20;
export const MAX_WICKETS = 10;

export const totalRuns = (b: Ball): number => b.batRuns + b.extraRuns;

/** Runs the batters physically ran, which decides the strike change. */
export const runsRun = (b: Ball): number =>
  b.batRuns + (b.extraType === 'b' || b.extraType === 'lb' ? b.extraRuns : b.extraType === 'wd' ? Math.max(0, b.extraRuns - 1) : 0);

/** The token the UI draws in a ball: 0,1,2,3,4,6,W,wd,nb. */
export const token = (b: Ball): string =>
  b.wicket ? 'W' : b.extraType === 'wd' ? 'wd' : b.extraType === 'nb' ? 'nb' : String(totalRuns(b));

export const oversText = (legal: number): string => `${Math.floor(legal / 6)}.${legal % 6}`;

/** Runs charged to the bowler: bat runs plus wides and no-balls, never byes or leg byes. */
const bowlerRuns = (b: Ball): number => b.batRuns + (b.extraType === 'wd' || b.extraType === 'nb' ? b.extraRuns : 0);

export interface BatterLine {
  name: string;
  r: number;
  b: number;
  fours: number;
  sixes: number;
  sr: number;
  out: boolean;
  how: string;
}
export interface BowlerLine {
  name: string;
  legal: number;
  overs: string;
  m: number;
  r: number;
  w: number;
  econ: number;
}
export interface InningsCard {
  innings: number;
  teamCode: string;
  teamName: string;
  runs: number;
  wickets: number;
  overs: string;
  legalBalls: number;
  ended: boolean;
  extras: { wd: number; nb: number; b: number; lb: number; total: number };
  batting: BatterLine[];
  bowling: BowlerLine[];
}

interface InningsState extends InningsCard {
  striker: string | null;
  nonStriker: string | null;
  lastOver: number;
  legalInLastOver: number;
  thisOver: string[];
  overRuns: number;
  bowler: string | null;
  lastSeq: number;
}

const r2 = (n: number): number => Math.round(n * 100) / 100;

function buildInnings(
  balls: Ball[],
  innings: number,
  teamCode: string,
  order: string[],
  target: number | null,
): InningsState {
  const lines = new Map<string, BatterLine>();
  const line = (name: string): BatterLine => {
    let l = lines.get(name);
    if (!l) lines.set(name, (l = { name, r: 0, b: 0, fours: 0, sixes: 0, sr: 0, out: false, how: 'not out' }));
    return l;
  };
  const bowl = new Map<string, BowlerLine & { perOver: Map<number, { legal: number; runs: number }> }>();
  const bl = (name: string) => {
    let l = bowl.get(name);
    if (!l) bowl.set(name, (l = { name, legal: 0, overs: '0.0', m: 0, r: 0, w: 0, econ: 0, perOver: new Map() }));
    return l;
  };

  let runs = 0, wickets = 0, legal = 0;
  const extras = { wd: 0, nb: 0, b: 0, lb: 0, total: 0 };
  let striker: string | null = order[0] ?? null;
  let non: string | null = order[1] ?? null;
  let next = 2;

  for (const b of balls) {
    runs += totalRuns(b);
    if (b.extraType) {
      extras[b.extraType] += b.extraRuns;
      extras.total += b.extraRuns;
    }
    const bat = line(b.striker);
    if (b.extraType !== 'wd') bat.b++;
    bat.r += b.batRuns;
    if (b.batRuns === 4) bat.fours++;
    if (b.batRuns === 6) bat.sixes++;

    const bw = bl(b.bowler);
    bw.r += bowlerRuns(b);
    const po = bw.perOver.get(b.over) ?? { legal: 0, runs: 0 };
    po.runs += bowlerRuns(b);
    if (b.legal) {
      legal++;
      bw.legal++;
      po.legal++;
    }
    bw.perOver.set(b.over, po);

    if (b.wicket && b.dismissal) {
      wickets++;
      line(b.dismissal.batter).out = true;
      line(b.dismissal.batter).how = b.dismissal.text;
      if (b.dismissal.kind !== 'run out') bw.w++;
      const replacement = next < order.length ? order[next++]! : null;
      if (b.dismissal.batter === striker) striker = replacement;
      else non = replacement;
    } else if (runsRun(b) % 2 === 1) {
      [striker, non] = [non, striker];
    }
    if (b.legal && legal % 6 === 0) [striker, non] = [non, striker];
  }

  // The two at the crease show up on the card even before they face a ball.
  if (striker) line(striker);
  if (non) line(non);

  const last = balls[balls.length - 1];
  const lastOver = last?.over ?? 0;
  const overBalls = balls.filter((b) => b.over === lastOver);
  const batting = order.filter((n) => lines.has(n)).map((n) => {
    const l = lines.get(n)!;
    return { ...l, sr: l.b ? r2((l.r / l.b) * 100) : 0 };
  });
  const bowling = [...bowl.values()].map((l) => {
    let m = 0;
    l.perOver.forEach((o) => { if (o.legal === 6 && o.runs === 0) m++; });
    return { name: l.name, legal: l.legal, overs: oversText(l.legal), m, r: l.r, w: l.w, econ: l.legal ? r2((l.r / l.legal) * 6) : 0 };
  });

  const ended = wickets >= MAX_WICKETS || legal >= MAX_OVERS * 6 || (target !== null && runs >= target);
  return {
    innings, teamCode, teamName: TEAMS[teamCode]?.name ?? teamCode, runs, wickets,
    overs: oversText(legal), legalBalls: legal, ended, extras, batting, bowling,
    striker: ended ? null : striker, nonStriker: ended ? null : non,
    lastOver, legalInLastOver: overBalls.filter((b) => b.legal).length,
    thisOver: overBalls.map(token), overRuns: overBalls.reduce((s, b) => s + totalRuns(b), 0),
    bowler: last?.bowler ?? null, lastSeq: last?.seq ?? 0,
  };
}

export interface Scoreboard {
  matchId: string;
  game: number;
  innings: number;
  complete: boolean;
  result: string | null;
  batting: { code: string; name: string; short: string };
  bowling: { code: string; name: string; short: string };
  runs: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  runRate: number;
  target: number | null;
  need: number | null;
  ballsLeft: number | null;
  requiredRate: number | null;
  striker: string | null;
  nonStriker: string | null;
  bowler: string | null;
  overNo: number;
  thisOver: string[];
  overRuns: number;
  /** The over fans may still call: the one after the last ball bowled. Null when the innings is over. */
  predictOver: number | null;
  ballsLeftInOver: number;
  lastSeq: number;
  innings_cards: InningsCard[];
}

export function resultText(first: InningsCard, second: InningsCard): string {
  const target = first.runs + 1;
  if (second.runs >= target) return `${second.teamName} won by ${MAX_WICKETS - second.wickets} wickets`;
  if (second.runs === first.runs) return 'Match tied';
  return `${first.teamName} won by ${target - 1 - second.runs} runs`;
}

export function computeScoreboard(all: Ball[], match: MatchRow): Scoreboard {
  const game = all.reduce((m, b) => Math.max(m, b.game), 1);
  const balls = all.filter((b) => b.game === game);
  const maxInnings = balls.reduce((m, b) => Math.max(m, b.innings), 1);

  const cards: InningsState[] = [];
  let target: number | null = null;
  for (let i = 1; i <= maxInnings; i++) {
    const code = battingTeam(match.batFirst, match.homeCode, match.awayCode, i);
    const inn = buildInnings(balls.filter((b) => b.innings === i), i, code, TEAMS[code]?.batters ?? [], i === 2 ? target : null);
    cards.push(inn);
    if (i === 1) target = inn.runs + 1;
  }
  const cur = cards[cards.length - 1]!;
  const chasing = cur.innings === 2;
  const bat = TEAMS[cur.teamCode]!;
  const bowlCode = cur.teamCode === match.homeCode ? match.awayCode : match.homeCode;
  const bowl = TEAMS[bowlCode]!;
  const complete = chasing && cur.ended;
  const ballsLeft = chasing ? MAX_OVERS * 6 - cur.legalBalls : null;
  const need = chasing && target !== null ? Math.max(0, target - cur.runs) : null;
  const overDone = cur.legalInLastOver >= 6;
  const predictOver = cur.ended || cur.lastOver >= MAX_OVERS ? null : cur.lastOver + 1;
  return {
    matchId: match.id,
    game,
    innings: cur.innings,
    complete,
    result: complete ? resultText(cards[0]!, cur) : null,
    batting: { code: bat.code, name: bat.name, short: bat.short },
    bowling: { code: bowl.code, name: bowl.name, short: bowl.short },
    runs: cur.runs,
    wickets: cur.wickets,
    legalBalls: cur.legalBalls,
    overs: cur.overs,
    runRate: cur.legalBalls ? r2((cur.runs / cur.legalBalls) * 6) : 0,
    target: chasing ? target : null,
    need,
    ballsLeft,
    requiredRate: need !== null && ballsLeft ? r2((need / ballsLeft) * 6) : null,
    striker: cur.striker,
    nonStriker: cur.nonStriker,
    bowler: cur.bowler,
    overNo: cur.lastOver || 1,
    thisOver: cur.thisOver,
    overRuns: cur.overRuns,
    predictOver,
    ballsLeftInOver: overDone ? 0 : 6 - cur.legalInLastOver,
    lastSeq: cur.lastSeq,
    innings_cards: cards.map(({ striker, nonStriker, lastOver, legalInLastOver, thisOver, overRuns, bowler, lastSeq, ...card }) => card),
  };
}

/** Runs scored in one over of one innings, from stored balls. */
export function overRuns(balls: Ball[], game: number, innings: number, over: number): number {
  return balls.filter((b) => b.game === game && b.innings === innings && b.over === over).reduce((s, b) => s + totalRuns(b), 0);
}

/** Display label for a delivery, e.g. 14.3 means 14 overs done, third ball of the 15th. */
export function ballLabel(legalBefore: number): string {
  return `${Math.floor(legalBefore / 6)}.${(legalBefore % 6) + 1}`;
}

export { surname };
