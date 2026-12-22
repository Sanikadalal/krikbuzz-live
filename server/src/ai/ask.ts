import type { Ball, MatchRow } from '../types.js';
import { TEAMS, surname } from '../teams.js';
import { oversText, totalRuns, token, computeScoreboard } from '../scoreboard.js';
import { generate } from './client.js';

/**
 * HOW WE STOP THE AI INVENTING STATS (walkthrough answer 2)
 * The model never sees a number and never writes an answer. It can only pick one of the fixed
 * question types below (and a player name that must exist in the rosters). The figures are then
 * computed by plain code from the stored balls, and the reply is built from a template. If the
 * question matches no type, or names someone who is not in the match, we refuse. The balls that
 * produced the number are returned too, so every answer shows its evidence.
 */

export interface Evidence {
  seq: number;
  at: string;
  v: string;
}
export interface AskResult {
  answer: string;
  refused: boolean;
  headline?: { value: string; label: string };
  evidence: Evidence[];
  intent?: string;
}

type Intent =
  | 'top_scorer' | 'top_wicket_taker' | 'score' | 'run_rate' | 'wickets' | 'sixes' | 'fours'
  | 'dot_balls' | 'best_over' | 'extras' | 'last_wicket' | 'batter_vs_bowler' | 'batter_runs' | 'bowler_figures';

const INTENTS: Intent[] = [
  'top_scorer', 'top_wicket_taker', 'score', 'run_rate', 'wickets', 'sixes', 'fours',
  'dot_balls', 'best_over', 'extras', 'last_wicket', 'batter_vs_bowler', 'batter_runs', 'bowler_figures',
];

export const REFUSAL =
  'I can’t answer that from this match. I only use balls already bowled, so I can’t predict, guess or answer about anything off the field.';

const PLAYERS = Object.values(TEAMS).flatMap((t) => t.batters);

/** Players named in the question, in the order they appear. Surname or full name. */
export function findPlayers(question: string): string[] {
  const q = question.toLowerCase();
  const hits: Array<[number, string]> = [];
  for (const p of PLAYERS) {
    const i = Math.min(...[p.toLowerCase(), surname(p).toLowerCase()].map((n) => {
      const m = new RegExp(`\\b${n}\\b`).exec(q);
      return m ? m.index : Infinity;
    }));
    if (i !== Infinity) hits.push([i, p]);
  }
  return hits.sort((a, b) => a[0] - b[0]).map((h) => h[1]);
}

const FUTURE = /\b(will|going to|gonna|predict|prediction|odds|chances?|likely|tomorrow|weather|forecast|win|wins|winner|winning|bet)\b/;

/** Rule based question typing. Cheap, deterministic, and works with no AI at all. */
export function classify(question: string): { intent: Intent; players: string[] } | null {
  const q = question.toLowerCase();
  const players = findPlayers(q);
  if (FUTURE.test(q)) return null;
  if (players.length >= 2 && /\b(against|vs|versus|off|facing|faced|v)\b/.test(q)) return { intent: 'batter_vs_bowler', players };
  if (/\bdot balls?\b|\bdots\b/.test(q)) return { intent: 'dot_balls', players };
  if (/\b(best|biggest|most expensive|costliest|highest scoring|most runs in an)\b.*\bover\b/.test(q)) return { intent: 'best_over', players };
  if (/\b(last|latest|recent|previous)\b.*\b(wicket|dismissal|out)\b|\bwho (got|was) out\b/.test(q)) return { intent: 'last_wicket', players };
  if (/\b(most wickets|top wicket|leading wicket|wicket taker|wicket-taker|taken the most)\b/.test(q)) return { intent: 'top_wicket_taker', players };
  if (/\b(top|highest|leading|best)\b.*\b(scorer|run scorer|batter|batsman)\b|\bmost runs\b|\bscored the most\b/.test(q)) return { intent: 'top_scorer', players };
  if (/\b(run ?rate|rpo|required rate|asking rate)\b/.test(q)) return { intent: 'run_rate', players };
  if (/\bsixes\b|\bsix hit\b|\bhow many sixes\b/.test(q)) return { intent: 'sixes', players };
  if (/\bfours\b|\bboundaries\b/.test(q)) return { intent: 'fours', players };
  if (/\bextras\b|\bwides?\b|\bno.?balls?\b|\bbyes\b/.test(q)) return { intent: 'extras', players };
  if (/\bhow many wickets\b|\bwickets (down|fallen|lost|so far)\b/.test(q) && players.length === 0) return { intent: 'wickets', players };
  if (/\b(score|scorecard|total|how many runs)\b/.test(q) && players.length === 0) return { intent: 'score', players };
  if (players.length >= 1 && /\b(bowl|bowled|bowling|figures|economy|conceded|wickets?)\b/.test(q)) return { intent: 'bowler_figures', players };
  if (players.length >= 1) return { intent: 'batter_runs', players };
  return null;
}

/** When the rules do not recognise the question, the model may only choose from the fixed list. */
async function classifyWithAi(question: string): Promise<{ intent: Intent; players: string[] } | null> {
  const res = await generate({
    system:
      'Map a cricket question to one query type. Reply with JSON only: {"intent": "<one of the list or none>", "players": ["<full names>"]}. ' +
      `Allowed intents: ${INTENTS.join(', ')}. Use "none" for predictions, opinions, or anything not answerable from balls already bowled. ` +
      `Players must come from this list: ${PLAYERS.join(', ')}. Never answer the question itself.`,
    prompt: question.slice(0, 200),
    json: true,
    maxTokens: 80,
    priority: 'high',
  });
  if (!res) return null;
  try {
    const v = JSON.parse(res.text) as { intent?: string; players?: unknown };
    if (!v.intent || !INTENTS.includes(v.intent as Intent)) return null;
    const players = Array.isArray(v.players) ? v.players.filter((p): p is string => typeof p === 'string' && PLAYERS.includes(p)) : [];
    return { intent: v.intent as Intent, players };
  } catch {
    return null;
  }
}

const plural = (n: number, w: string) => `${n} ${n === 1 ? w : /(s|x)$/.test(w) ? `${w}es` : `${w}s`}`;

function labels(balls: Ball[]): Map<number, string> {
  const m = new Map<number, string>();
  const legal = new Map<string, number>();
  for (const b of balls) {
    const k = `${b.game}-${b.innings}`;
    const n = legal.get(k) ?? 0;
    m.set(b.seq, `${Math.floor(n / 6)}.${(n % 6) + 1}`);
    if (b.legal) legal.set(k, n + 1);
  }
  return m;
}

export function answerFrom(
  intent: Intent, players: string[], balls: Ball[], match: MatchRow,
): AskResult {
  const at = labels(balls);
  const ev = (list: Ball[], max = 12): Evidence[] =>
    list.slice(-max).map((b) => ({ seq: b.seq, at: at.get(b.seq) ?? '', v: token(b) }));
  const none = (what: string): AskResult => ({ answer: `There’s nothing in this match yet about ${what}.`, refused: false, evidence: [], intent });
  if (!balls.length) return none('that');

  const board = computeScoreboard(balls, match);
  const faced = (b: Ball) => b.extraType !== 'wd';
  const isDot = (b: Ball) => b.legal && totalRuns(b) === 0 && !b.wicket;

  switch (intent) {
    case 'top_scorer': {
      const runs = new Map<string, number>();
      for (const b of balls) runs.set(b.striker, (runs.get(b.striker) ?? 0) + b.batRuns);
      const top = [...runs.entries()].sort((a, b) => b[1] - a[1]);
      const [name, r] = top[0]!;
      const tied = top.filter((t) => t[1] === r).map((t) => t[0]);
      const mine = balls.filter((b) => b.striker === name);
      const bf = mine.filter(faced).length;
      return {
        answer: tied.length > 1
          ? `${tied.join(' and ')} are level on top with ${plural(r, 'run')} each.`
          : `${name} is the top scorer with ${plural(r, 'run')} off ${plural(bf, 'ball')}.`,
        refused: false, headline: { value: String(r), label: `runs off ${plural(bf, 'ball')}` }, evidence: ev(mine.filter((b) => b.batRuns > 0)), intent,
      };
    }
    case 'top_wicket_taker': {
      const w = new Map<string, number>();
      for (const b of balls) if (b.wicket && b.dismissal && b.dismissal.kind !== 'run out') w.set(b.bowler, (w.get(b.bowler) ?? 0) + 1);
      if (!w.size) return none('wickets');
      const top = [...w.entries()].sort((a, b) => b[1] - a[1])[0]!;
      return {
        answer: `${top[0]} has the most wickets with ${top[1]}.`, refused: false,
        headline: { value: String(top[1]), label: top[1] === 1 ? 'wicket' : 'wickets' },
        evidence: ev(balls.filter((b) => b.wicket && b.bowler === top[0])), intent,
      };
    }
    case 'score':
      return {
        answer: `${board.batting.name} are ${board.runs}/${board.wickets} after ${board.overs} overs.` +
          (board.need !== null ? ` They need ${board.need} more from ${board.ballsLeft} balls.` : ''),
        refused: false, headline: { value: `${board.runs}/${board.wickets}`, label: `after ${board.overs} overs` }, evidence: ev(balls), intent,
      };
    case 'run_rate':
      return {
        answer: `The run rate is ${board.runRate.toFixed(2)}.` + (board.requiredRate !== null ? ` The required rate is ${board.requiredRate.toFixed(2)}.` : ''),
        refused: false, headline: { value: board.runRate.toFixed(2), label: 'runs per over' }, evidence: [], intent,
      };
    case 'wickets':
      return {
        answer: `${plural(board.wickets, 'wicket')} down for ${board.runs}.`, refused: false,
        headline: { value: String(board.wickets), label: board.wickets === 1 ? 'wicket down' : 'wickets down' },
        evidence: ev(balls.filter((b) => b.innings === board.innings && b.wicket)), intent,
      };
    case 'sixes':
    case 'fours': {
      const want = intent === 'sixes' ? 6 : 4;
      const who = players[0];
      const hits = balls.filter((b) => b.batRuns === want && (!who || b.striker === who));
      const word = intent === 'sixes' ? 'six' : 'four';
      return {
        answer: `${who ? `${who} has hit ` : 'There have been '}${plural(hits.length, word)} in this match.`, refused: false,
        headline: { value: String(hits.length), label: hits.length === 1 ? word : `${word}s` }, evidence: ev(hits), intent,
      };
    }
    case 'dot_balls': {
      const dots = balls.filter(isDot);
      if (players[0]) {
        const mine = dots.filter((b) => b.bowler === players[0] || b.striker === players[0]);
        return { answer: `${players[0]} was involved in ${plural(mine.length, 'dot ball')}.`, refused: false, headline: { value: String(mine.length), label: 'dot balls' }, evidence: ev(mine), intent };
      }
      const by = new Map<string, number>();
      for (const b of dots) by.set(b.bowler, (by.get(b.bowler) ?? 0) + 1);
      const top = [...by.entries()].sort((a, b) => b[1] - a[1])[0];
      if (!top) return none('dot balls');
      return { answer: `${top[0]} has bowled the most dot balls, ${top[1]}.`, refused: false, headline: { value: String(top[1]), label: 'dot balls' }, evidence: ev(dots.filter((b) => b.bowler === top[0])), intent };
    }
    case 'best_over': {
      const by = new Map<string, Ball[]>();
      for (const b of balls) {
        const k = `${b.innings}-${b.over}`;
        by.set(k, [...(by.get(k) ?? []), b]);
      }
      const done = [...by.entries()].filter(([, v]) => v.filter((b) => b.legal).length === 6);
      const best = done.map(([k, v]) => ({ k, v, r: v.reduce((s, b) => s + totalRuns(b), 0) })).sort((a, b) => b.r - a.r)[0];
      if (!best) return none('a finished over');
      const over = best.v[0]!.over;
      return {
        answer: `The best over so far is over ${over} of innings ${best.v[0]!.innings}, ${best.v[0]!.bowler} bowling, which went for ${best.r}.`,
        refused: false, headline: { value: String(best.r), label: `runs in over ${over}` }, evidence: ev(best.v), intent,
      };
    }
    case 'extras': {
      const ex = board.innings_cards.find((c) => c.innings === board.innings)!.extras;
      return {
        answer: `${plural(ex.total, 'extra')} this innings: ${ex.wd} wides, ${ex.nb} no balls, ${ex.b} byes, ${ex.lb} leg byes.`, refused: false,
        headline: { value: String(ex.total), label: 'extras' }, evidence: ev(balls.filter((b) => b.innings === board.innings && b.extraType)), intent,
      };
    }
    case 'last_wicket': {
      const w = [...balls].reverse().find((b) => b.wicket && b.dismissal);
      if (!w) return none('a wicket');
      const runs = balls.filter((b) => b.innings === w.innings && b.striker === w.dismissal!.batter).reduce((s, b) => s + b.batRuns, 0);
      return {
        answer: `${w.dismissal!.batter} was the last to go, ${w.dismissal!.text}, for ${runs}.`, refused: false,
        headline: { value: String(runs), label: `${w.dismissal!.batter} out` }, evidence: ev([w]), intent,
      };
    }
    case 'batter_vs_bowler': {
      const [a, b2] = players as [string, string];
      const hits = balls.filter((b) => (b.striker === a && b.bowler === b2) || (b.striker === b2 && b.bowler === a));
      if (!hits.length) return none(`${surname(a)} against ${surname(b2)}`);
      const batter = hits[0]!.striker;
      const r = hits.reduce((s, b) => s + b.batRuns, 0), n = hits.filter(faced).length;
      const sr = n ? Math.round((r / n) * 100) : 0;
      return {
        answer: `${batter} has ${plural(r, 'run')} off ${plural(n, 'ball')} against ${hits[0]!.bowler}, a strike rate of ${sr}.`, refused: false,
        headline: { value: String(r), label: `runs off ${plural(n, 'ball')}` }, evidence: ev(hits), intent,
      };
    }
    case 'batter_runs': {
      const p = players[0]!;
      const mine = balls.filter((b) => b.striker === p);
      if (!mine.length) return none(p);
      const r = mine.reduce((s, b) => s + b.batRuns, 0), n = mine.filter(faced).length;
      return {
        answer: `${p} has ${plural(r, 'run')} off ${plural(n, 'ball')}, a strike rate of ${n ? Math.round((r / n) * 100) : 0}.`, refused: false,
        headline: { value: String(r), label: `runs off ${plural(n, 'ball')}` }, evidence: ev(mine.filter((b) => b.batRuns > 0)), intent,
      };
    }
    case 'bowler_figures': {
      const p = players[0]!;
      const mine = balls.filter((b) => b.bowler === p);
      if (!mine.length) return none(p);
      const legal = mine.filter((b) => b.legal).length;
      const r = mine.reduce((s, b) => s + b.batRuns + (b.extraType === 'wd' || b.extraType === 'nb' ? b.extraRuns : 0), 0);
      const w = mine.filter((b) => b.wicket && b.dismissal?.kind !== 'run out').length;
      return {
        answer: `${p} has ${plural(w, 'wicket')} for ${r} from ${oversText(legal)} overs.`, refused: false,
        headline: { value: `${w}/${r}`, label: `${oversText(legal)} overs` }, evidence: ev(mine.filter((b) => b.wicket)), intent,
      };
    }
  }
}

export async function askMatch(question: string, balls: Ball[], match: MatchRow): Promise<AskResult> {
  const refuse = (): AskResult => ({ answer: REFUSAL, refused: true, evidence: [] });
  let c = classify(question);
  if (!c && !FUTURE.test(question.toLowerCase())) c = await classifyWithAi(question);
  if (!c) return refuse();
  // Intents that need names must have them, otherwise there is nothing grounded to compute.
  if (c.intent === 'batter_vs_bowler' && c.players.length < 2) return refuse();
  if ((c.intent === 'batter_runs' || c.intent === 'bowler_figures') && c.players.length < 1) return refuse();
  return answerFrom(c.intent, c.players, balls, match);
}
