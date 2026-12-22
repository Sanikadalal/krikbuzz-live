// Mirrors the server wire format. See server/src/balls.ts and server/src/scoreboard.ts.
export interface Dismissal {
  kind: string;
  batter: string;
  fielder?: string;
  text: string;
}

export interface BallMsg {
  type: 'ball';
  matchId: string;
  seq: number;
  game: number;
  innings: number;
  over: number;
  at: string;
  legal: boolean;
  striker: string;
  nonStriker: string;
  bowler: string;
  runs: number;
  extraType: string | null;
  extras: number;
  total: number;
  wicket: boolean;
  dismissal: Dismissal | null;
  v: string;
  shot: { angle: number; dist: number };
  commentary: string;
  commentarySource: string;
  ts: string;
}

export interface BatterLine { name: string; r: number; b: number; fours: number; sixes: number; sr: number; out: boolean; how: string }
export interface BowlerLine { name: string; legal: number; overs: string; m: number; r: number; w: number; econ: number }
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
export interface TeamRef { code: string; name: string; short: string }

export interface Scoreboard {
  matchId: string;
  game: number;
  innings: number;
  complete: boolean;
  result: string | null;
  batting: TeamRef;
  bowling: TeamRef;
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
  predictOver: number | null;
  ballsLeftInOver: number;
  lastSeq: number;
  innings_cards: InningsCard[];
}

export interface User { id: number; email: string; name: string; role: 'fan' | 'admin' }
export interface ChatMsg { id: number; text: string; ts: string; user: { id: number; name: string } }
export interface LeaderRow { rank: number; userId: number; name: string; points: number; calls: number; exact: number }

export interface MatchSummary {
  id: string;
  status: 'live' | 'upcoming' | 'finished';
  home: TeamRef;
  away: TeamRef;
  startsAt: string | null;
  resultText: string | null;
  score: Scoreboard | null;
}
