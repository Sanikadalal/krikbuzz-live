import type { Ball } from './types.js';
import { surname } from './teams.js';

/**
 * The plain line comes from the ball alone, so the feed never waits for an AI call
 * and the fallback is always there. The AI line replaces it when it arrives in time.
 */
export function plainLine(b: Ball): string {
  const bat = surname(b.striker);
  if (b.wicket && b.dismissal) return `Wicket. ${surname(b.dismissal.batter)} ${b.dismissal.text}.`;
  if (b.extraType === 'wd') return 'Wide.';
  if (b.extraType === 'nb') return b.batRuns ? `No ball, and ${b.batRuns} off the bat.` : 'No ball.';
  if (b.extraType === 'lb') return 'Leg bye.';
  if (b.extraType === 'b') return 'Bye.';
  if (b.batRuns === 6) return `Six runs, ${bat} clears the rope.`;
  if (b.batRuns === 4) return `Four runs to ${bat}.`;
  if (b.batRuns === 0) return 'Dot ball.';
  return b.batRuns === 1 ? 'One run.' : `${b.batRuns} runs.`;
}
