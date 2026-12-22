export type ExtraType = 'wd' | 'nb' | 'b' | 'lb' | null;
export type DismissalKind = 'bowled' | 'caught' | 'lbw' | 'run out' | 'stumped';

export interface Dismissal {
  kind: DismissalKind;
  batter: string;
  fielder?: string;
  /** Scorecard text, e.g. "c Shah b Rao". */
  text: string;
}

/** One stored delivery. Rows are append-only; seq is per match and increases by 1. */
export interface Ball {
  matchId: string;
  seq: number;
  game: number;
  innings: number;
  over: number; // 1-based over this delivery belongs to
  legal: boolean; // wides and no-balls are not legal deliveries
  striker: string;
  nonStriker: string;
  bowler: string;
  batRuns: number;
  extraType: ExtraType;
  extraRuns: number;
  wicket: boolean;
  dismissal: Dismissal | null;
  shotAngle: number;
  shotDist: number;
  createdAt: string;
}

export interface Team {
  code: string;
  name: string;
  short: string;
  batters: string[]; // batting order
  bowlers: string[]; // five bowlers, four overs each
  keeper: string;
  fielders: string[];
}

export interface MatchRow {
  id: string;
  homeCode: string;
  awayCode: string;
  batFirst: string;
  status: 'live' | 'upcoming' | 'finished';
  startsAt: string | null;
  resultText: string | null;
}

export interface Role {
  id: number;
  email: string;
  name: string;
  role: 'fan' | 'admin';
}
