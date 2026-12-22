import type { BallMsg } from './types';

export const surname = (full: string): string => full.split(' ').slice(-1)[0] ?? full;
export const plural = (n: number, w: string): string => `${n} ${n === 1 ? w : w + 's'}`;

/** Short caption for a delivery, e.g. "Four to Kurian". */
export function ballLabel(b: BallMsg): string {
  const bat = surname(b.striker);
  if (b.wicket && b.dismissal) return `${surname(b.dismissal.batter)} ${b.dismissal.text}`;
  if (b.extraType === 'wd') return 'Wide';
  if (b.extraType === 'nb') return 'No ball';
  if (b.runs === 4) return `Four to ${bat}`;
  if (b.runs === 6) return `Six to ${bat}`;
  if (b.total === 0) return 'Dot ball';
  return `${bat}, ${plural(b.total, 'run')}`;
}

/**
 * Where the ball ended up on the 390x480 ground picture. Matches the design's trace:
 * angle and distance from the pitch, with a little perspective so far shots shrink.
 */
export function shotEnd(angle: number, dist: number): { x: number; y: number } {
  const rad = (angle * Math.PI) / 180;
  const fx = Math.cos(rad) * dist * 68;
  const fy = -Math.sin(rad) * dist * 68;
  const per = 1 + 0.00486 * fy;
  return { x: 195 + (fx * 2.0817) / per, y: (285.2 + 0.2656 * fy) / per };
}
