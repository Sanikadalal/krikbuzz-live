import { q } from '../db.js';
import { surname } from '../teams.js';
import type { Ball } from '../types.js';
import { generate } from './client.js';

const SYSTEM =
  'You write ONE line of live cricket commentary, at most 20 words. Use only the facts you are given. ' +
  'Never add a number, score, statistic, player or team that is not in the facts. Plain text, no quotes, no emoji.';

function facts(b: Ball, at: string): string {
  const out = b.wicket && b.dismissal
    ? `wicket: ${b.dismissal.kind}, ${surname(b.dismissal.batter)} ${b.dismissal.text}`
    : b.extraType === 'wd' ? 'wide'
    : b.extraType === 'nb' ? `no ball, ${b.batRuns} off the bat`
    : b.extraType === 'lb' ? 'leg bye, 1 run'
    : b.batRuns === 0 ? 'dot ball' : `${b.batRuns} run${b.batRuns === 1 ? '' : 's'} off the bat`;
  return `Ball ${at}. Bowler ${surname(b.bowler)}. Batter ${surname(b.striker)}. Outcome: ${out}.`;
}

/** Numbers in the line must come from the facts. A line that invents one is thrown away. */
export function lineIsGrounded(line: string, factText: string): boolean {
  const allowed = new Set(factText.match(/\d+/g) ?? []);
  const words: Record<string, string> = { one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8' };
  for (const n of line.match(/\d+/g) ?? []) if (!allowed.has(n)) return false;
  for (const w of line.toLowerCase().match(/\b(one|two|three|four|five|six|seven|eight)\b/g) ?? []) {
    // "four" and "six" are cricket words when the ball really was a four or six; the rest must match a stated count.
    if (/^(four|six)$/.test(w) && new RegExp(`\\b${words[w]}\\b`).test(factText)) continue;
    if (!allowed.has(words[w]!)) return false;
  }
  // Counts and milestones ("third four", "fifty", "century") are statistics too, so they must be in the facts.
  const stats = /\b(first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|hundred|fifty|century|ton|hat-?trick|maiden|record|streak)\b/g;
  for (const w of line.toLowerCase().match(stats) ?? []) if (!factText.toLowerCase().includes(w)) return false;
  return !/\n/.test(line) && line.length <= 160;
}

/**
 * AI upgrade of the plain line. Called without await after the ball is already stored and
 * broadcast, so a slow or dead provider can only mean the plain line stays.
 */
export async function upgradeCommentary(
  b: Ball, at: string, onLine: (text: string, source: string) => void,
): Promise<void> {
  const f = facts(b, at);
  const res = await generate({ system: SYSTEM, prompt: f, maxTokens: 60, priority: 'low' });
  if (!res) return;
  const line = res.text.replace(/^["'\s]+|["'\s]+$/g, '');
  if (!lineIsGrounded(line, f)) return;
  await q('UPDATE commentary SET text=$3, source=$4, updated_at=now() WHERE match_id=$1 AND seq=$2', [b.matchId, b.seq, line, res.provider]);
  onLine(line, res.provider);
}
