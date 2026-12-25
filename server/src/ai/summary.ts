import { lineIsGrounded } from './commentary.js';
import { generate } from './client.js';
import { overRuns, surname, type InningsCard } from '../scoreboard.js';
import type { Ball } from '../types.js';

export interface InningsSummary {
  innings: number;
  headline: string;
  highlights: string[];
  source: 'gemini' | 'fallback' | 'plain';
  complete: boolean;
}

const SYSTEM =
  'You write ONE headline sentence, at most 25 words, summarising a cricket innings. Use only the facts you are given. ' +
  'Never add a number, player or team that is not in the facts. Plain text, no quotes, no emoji.';

const cache = new Map<string, InningsSummary>();

/** The three highlights are computed from stored balls, so every number in them is real. */
export function highlightsFor(card: InningsCard, balls: Ball[]): string[] {
  const out: string[] = [];
  const top = [...card.batting].sort((a, b) => b.r - a.r)[0];
  if (top && top.b > 0) out.push(`${surname(top.name)} top-scored with ${top.r} off ${top.b}, with ${top.fours} ${top.fours === 1 ? 'four' : 'fours'} and ${top.sixes} ${top.sixes === 1 ? 'six' : 'sixes'}.`);
  const bowl = [...card.bowling].filter((b) => b.legal > 0).sort((a, b) => b.w - a.w || a.econ - b.econ)[0];
  if (bowl) out.push(`${surname(bowl.name)} took ${bowl.w} for ${bowl.r} in ${bowl.overs} overs.`);
  const game = balls[0]?.game ?? 1;
  let best = { over: 0, runs: -1 };
  for (let o = 1; o <= 20; o++) {
    if (!balls.some((b) => b.game === game && b.innings === card.innings && b.over === o)) continue;
    const r = overRuns(balls, game, card.innings, o);
    if (r > best.runs) best = { over: o, runs: r };
  }
  if (best.runs >= 0) out.push(`The best over was over ${best.over}, which went for ${best.runs}.`);
  return out.slice(0, 3);
}

export async function summariseInnings(card: InningsCard, balls: Ball[], complete: boolean): Promise<InningsSummary> {
  const key = `${balls[0]?.matchId}:${balls[0]?.game}:${card.innings}:${card.legalBalls}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const highlights = highlightsFor(card, balls);
  const plain = `${card.teamName} ${complete ? 'finished on' : 'are'} ${card.runs}/${card.wickets} after ${card.overs} overs.`;
  const facts = `${plain} ${highlights.join(' ')}`;
  let headline = plain;
  let source: InningsSummary['source'] = 'plain';
  const res = await generate({ system: SYSTEM, prompt: facts, maxTokens: 80, priority: 'high' });
  if (res) {
    const line = res.text.replace(/^["'\s]+|["'\s]+$/g, '');
    if (lineIsGrounded(line, facts)) { headline = line; source = res.provider; }
  }
  const s: InningsSummary = { innings: card.innings, headline, highlights, source, complete };
  // Only cache an AI line; a plain fallback may be upgraded on the next request.
  if (source !== 'plain') { cache.set(key, s); if (cache.size > 50) cache.delete(cache.keys().next().value!); }
  return s;
}
