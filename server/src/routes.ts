import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { login, requireAdmin, requireAuth, signup } from './auth.js';
import { ballsSince, currentGameBalls, getMatch, lastSeq, rowToMatch } from './balls.js';
import { q } from './db.js';
import { hub } from './hub.js';
import { fanoutStats } from './metrics.js';
import { chatRateLimit, moderate } from './moderation.js';
import { BUCKETS, leaderboard, openOver, placePrediction } from './predictions.js';
import { computeScoreboard } from './scoreboard.js';
import { scoreboardFor } from './state.js';
import { TEAMS } from './teams.js';
import { askMatch } from './ai/ask.js';
import { summariseInnings } from './ai/summary.js';
import { aiConfigured } from './ai/client.js';
import { bowlOne, getSimState, updateSimState } from './sim/loop.js';

export const api = Router();

// Express 4 does not catch rejected promises, so every async handler goes through this.
const h = (fn: (req: Request, res: Response) => Promise<unknown>) => (req: Request, res: Response) =>
  fn(req, res).catch((e) => {
    console.error(req.method, req.path, e);
    res.status(500).json({ error: 'internal_error' });
  });

const param = (req: Request, k: string): string => String(req.params[k] ?? '');

async function matchOr404(req: Request, res: Response) {
  const m = await getMatch(param(req, 'id'));
  if (!m) res.status(404).json({ error: 'match_not_found' });
  return m;
}

api.get('/health', (_req, res) => res.json({ status: 'ok' }));

api.post('/auth/signup', h(signup));
api.post('/auth/login', h(login));
api.get('/auth/me', requireAuth, (req, res) => res.json({ user: req.user }));

const teamView = (code: string) => ({ code, name: TEAMS[code]?.name ?? code, short: TEAMS[code]?.short ?? code });

api.get('/matches', h(async (_req, res) => {
  const { rows } = await q('SELECT * FROM matches ORDER BY CASE status WHEN \'live\' THEN 0 WHEN \'upcoming\' THEN 1 ELSE 2 END, starts_at NULLS LAST, id');
  const matches = await Promise.all(rows.map(async (r) => {
    const m = rowToMatch(r);
    const base = { id: m.id, status: m.status, home: teamView(m.homeCode), away: teamView(m.awayCode), startsAt: m.startsAt, resultText: m.resultText };
    if (m.status !== 'live') return { ...base, score: null };
    const board = await scoreboardFor(m.id);
    return { ...base, score: board };
  }));
  res.json({ matches });
}));

api.get('/matches/:id', h(async (req, res) => {
  const m = await matchOr404(req, res);
  if (!m) return;
  res.json({
    match: { id: m.id, status: m.status, home: teamView(m.homeCode), away: teamView(m.awayCode), resultText: m.resultText },
    score: await scoreboardFor(m.id),
  });
}));

api.get('/matches/:id/scoreboard', h(async (req, res) => {
  const m = await matchOr404(req, res);
  if (!m) return;
  res.json(computeScoreboard(await currentGameBalls(m.id), m));
}));

/** Every ball after ?since=, oldest first. The same rows the WebSocket replays. */
api.get('/matches/:id/balls', h(async (req, res) => {
  const m = await matchOr404(req, res);
  if (!m) return;
  const since = Math.max(0, Math.floor(Number(req.query.since ?? 0)) || 0);
  const limit = Math.min(5000, Math.max(1, Math.floor(Number(req.query.limit ?? 5000)) || 5000));
  const balls = await ballsSince(m.id, since, limit + 1);
  const hasMore = balls.length > limit;
  res.json({ balls: hasMore ? balls.slice(0, limit) : balls, hasMore, lastSeq: await lastSeq(m.id) });
}));

const predictionSchema = z.object({
  innings: z.number().int().min(1).max(2),
  over: z.number().int().min(1).max(20),
  bucket: z.enum(BUCKETS),
});

api.post('/matches/:id/predictions', requireAuth, h(async (req, res) => {
  const m = await matchOr404(req, res);
  if (!m) return;
  const p = predictionSchema.safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: 'invalid_input', message: 'Send innings (1-2), over (1-20) and bucket (0-5, 6-10, 11+).' });
  const board = computeScoreboard(await currentGameBalls(m.id), m);
  const r = await placePrediction(req.user!.id, m.id, board, p.data.innings, p.data.over, p.data.bucket);
  if (!r.ok) return res.status(r.status).json({ error: r.code, message: r.message });
  res.status(201).json({ prediction: r.prediction });
}));

/** The fan's own calls, newest first, plus the over currently open. */
api.get('/matches/:id/predictions/mine', requireAuth, h(async (req, res) => {
  const m = await matchOr404(req, res);
  if (!m) return;
  const { rows } = await q(
    `SELECT game, innings, over, bucket, points, actual, settled_at FROM predictions
      WHERE match_id=$1 AND user_id=$2 ORDER BY id DESC LIMIT 20`,
    [m.id, req.user!.id],
  );
  const board = computeScoreboard(await currentGameBalls(m.id), m);
  res.json({ predictions: rows, open: openOver(board) });
}));

api.get('/matches/:id/leaderboard', h(async (req, res) => {
  const m = await matchOr404(req, res);
  if (!m) return;
  res.json({ leaderboard: await leaderboard(m.id, 50) });
}));

const chatSchema = z.object({ text: z.string().trim().min(1).max(280) });

api.get('/matches/:id/chat', h(async (req, res) => {
  const m = await matchOr404(req, res);
  if (!m) return;
  const { rows } = await q(
    `SELECT c.id, c.text, c.created_at AS ts, u.id AS user_id, u.name FROM chat_messages c
       JOIN users u ON u.id = c.user_id WHERE c.match_id = $1 ORDER BY c.id DESC LIMIT 50`,
    [m.id],
  );
  res.json({ messages: rows.reverse().map((r) => ({ id: r.id, text: r.text, ts: r.ts, user: { id: r.user_id, name: r.name } })) });
}));

api.post('/matches/:id/chat', requireAuth, h(async (req, res) => {
  const m = await matchOr404(req, res);
  if (!m) return;
  const p = chatSchema.safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: 'invalid_input', message: 'Send text, 1 to 280 characters.' });
  const limit = chatRateLimit(req.user!.id);
  if (!limit.ok) {
    res.setHeader('Retry-After', Math.ceil(limit.retryAfterMs / 1000));
    return res.status(429).json({ error: 'rate_limited', message: 'Five messages in 10 seconds is the limit.', retryAfterMs: limit.retryAfterMs });
  }
  const verdict = await moderate(p.data.text);
  if (!verdict.allowed) {
    await q('INSERT INTO moderation_log (match_id, user_id, text, reason) VALUES ($1,$2,$3,$4)', [m.id, req.user!.id, p.data.text, `${verdict.source}: ${verdict.reason}`]);
    return res.status(422).json({ error: 'blocked', message: 'Not sent, because it looks abusive.', reason: verdict.reason });
  }
  const { rows } = await q('INSERT INTO chat_messages (match_id, user_id, text) VALUES ($1,$2,$3) RETURNING id, created_at', [m.id, req.user!.id, p.data.text]);
  const message = { id: rows[0].id, text: p.data.text, ts: rows[0].created_at, user: { id: req.user!.id, name: req.user!.name } };
  hub.broadcast(m.id, { type: 'chat', message });
  res.status(201).json({ message });
}));

/** G2: highlights are computed from stored balls; the model only words the headline and is checked against them. */
api.get('/matches/:id/summary', h(async (req, res) => {
  const m = await matchOr404(req, res);
  if (!m) return;
  const balls = await currentGameBalls(m.id);
  const board = computeScoreboard(balls, m);
  const want = Number(req.query.innings) || board.innings;
  const card = board.innings_cards.find((c) => c.innings === want);
  if (!card || card.legalBalls === 0) return res.status(404).json({ error: 'no_innings', message: 'That innings has no balls yet.' });
  res.json(await summariseInnings(card, balls, card.ended));
}));

const askSchema = z.object({ question: z.string().trim().min(1).max(300) });

api.post('/matches/:id/ask', h(async (req, res) => {
  const m = await matchOr404(req, res);
  if (!m) return;
  const p = askSchema.safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: 'invalid_input', message: 'Send a question.' });
  const result = await askMatch(p.data.question, await currentGameBalls(m.id), m);
  res.json(result);
}));

const simSchema = z.object({
  action: z.enum(['pause', 'resume', 'restart', 'step', 'interval']).default('step'),
  intervalMs: z.union([z.literal(2000), z.literal(3000)]).optional(),
});

/** Admin only: pause, resume, bowl one ball now, restart the match, or change the pace. */
api.post('/matches/:id/simulate', requireAdmin, h(async (req, res) => {
  const m = await matchOr404(req, res);
  if (!m) return;
  const p = simSchema.safeParse(req.body ?? {});
  if (!p.success) return res.status(400).json({ error: 'invalid_input' });
  const { action, intervalMs } = p.data;
  if (action === 'pause') await updateSimState(m.id, { paused: true });
  else if (action === 'resume') await updateSimState(m.id, { paused: false });
  else if (action === 'restart') await updateSimState(m.id, { restartRequested: true, paused: false });
  else if (action === 'interval' && intervalMs) await updateSimState(m.id, { intervalMs });
  else if (action === 'step') await bowlOne(m.id);
  res.json({ ok: true, simulator: await getSimState(m.id), lastSeq: await lastSeq(m.id) });
}));

/** Numbers for the admin screen. Gaps are counted from the table, not from a counter. */
api.get('/matches/:id/admin', requireAdmin, h(async (req, res) => {
  const m = await matchOr404(req, res);
  if (!m) return;
  const { rows: g } = await q(
    `SELECT COUNT(*)::int AS balls, COALESCE(MAX(seq),0)::int AS last, COALESCE(MIN(seq),0)::int AS first FROM balls WHERE match_id=$1`, [m.id]);
  const { rows: b } = await q(`SELECT COUNT(*)::int AS n FROM moderation_log WHERE match_id=$1`, [m.id]);
  const { rows: pending } = await q(`SELECT COUNT(*)::int AS n FROM commentary WHERE match_id=$1 AND source='plain'`, [m.id]);
  const balls = g[0];
  res.json({
    simulator: await getSimState(m.id),
    fansConnected: hub.count(m.id),
    lastSeq: balls.last,
    gaps: balls.balls ? balls.last - balls.first + 1 - balls.balls : 0,
    fanout: fanoutStats(),
    blockedMessages: b[0].n,
    plainCommentary: pending[0].n,
    aiConfigured: aiConfigured(),
  });
}));
