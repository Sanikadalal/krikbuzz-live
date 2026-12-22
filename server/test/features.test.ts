import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scorePrediction, bucketOf } from '../src/predictions.js';
import { checkRules, chatRateLimit } from '../src/moderation.js';
import { lineIsGrounded } from '../src/ai/commentary.js';
import { classify, answerFrom, askMatch, REFUSAL } from '../src/ai/ask.js';
import { nextBall } from '../src/sim/engine.js';
import type { Ball, MatchRow } from '../src/types.js';

const match: MatchRow = { id: 'demo', homeCode: 'KOC', awayCode: 'NAG', batFirst: 'NAG', status: 'live', startsAt: null, resultText: null };

test('buckets and scoring: 10 exact, 3 neighbour, 0 otherwise', () => {
  assert.equal(bucketOf(5), '0-5');
  assert.equal(bucketOf(6), '6-10');
  assert.equal(bucketOf(10), '6-10');
  assert.equal(bucketOf(11), '11+');
  assert.equal(scorePrediction('6-10', 8), 10);
  assert.equal(scorePrediction('0-5', 8), 3);
  assert.equal(scorePrediction('11+', 8), 3);
  assert.equal(scorePrediction('0-5', 12), 0);
  assert.equal(scorePrediction('11+', 2), 0);
  assert.equal(scorePrediction('11+', 13), 10);
});

test('moderation blocks abuse and lets cricket banter through', () => {
  for (const bad of ['you are a stupid idiot', 'f u c k you', 'fuuuuck this', 'go kill yourself', 'you useless clown', 'what a bhenchod umpire']) {
    assert.equal(checkRules(bad).allowed, false, bad);
  }
  for (const ok of ['What a shot by Menon!', 'That slog was stupid, 48 off 33 is just singles', 'Rao has been brilliant', 'Over 14 was a classic']) {
    assert.equal(checkRules(ok).allowed, true, ok);
  }
});

test('chat rate limit is 5 per 10 seconds per fan', () => {
  const t = 1_000_000;
  for (let i = 0; i < 5; i++) assert.equal(chatRateLimit(901, t + i * 100).ok, true);
  const sixth = chatRateLimit(901, t + 600);
  assert.equal(sixth.ok, false);
  assert.equal(chatRateLimit(902, t + 600).ok, true, 'other fans are unaffected');
  assert.equal(chatRateLimit(901, t + 10_001).ok, true, 'window slides after 10s');
});

test('AI commentary may not invent numbers', () => {
  const facts = 'Ball 14.3. Bowler Rao. Batter Kurian. Outcome: 4 runs off the bat.';
  assert.equal(lineIsGrounded('Kurian drives Rao for four through the covers.', facts), true);
  assert.equal(lineIsGrounded('Kurian reaches 50 with that four.', facts), false);
  assert.equal(lineIsGrounded('That is his third four of the night.', facts), false);
});

// A short fixed innings for the Ask tests.
function ball(over: number, i: number, p: Partial<Ball>): Ball {
  return {
    matchId: 'demo', seq: i, game: 1, innings: 1, over, legal: true, striker: 'Karan Bhosale', nonStriker: 'Yash Deshmukh',
    bowler: 'Joel Mathew', batRuns: 0, extraType: null, extraRuns: 0, wicket: false, dismissal: null, shotAngle: 0, shotDist: 0.2,
    createdAt: '', ...p,
  };
}
const data: Ball[] = [
  ball(1, 1, { batRuns: 4 }), ball(1, 2, { batRuns: 6 }), ball(1, 3, { batRuns: 0 }), ball(1, 4, { batRuns: 1, striker: 'Yash Deshmukh', nonStriker: 'Karan Bhosale' }),
  ball(1, 5, { batRuns: 0 }), ball(1, 6, { batRuns: 0 }),
];

test('Ask classifies questions without an AI', () => {
  assert.equal(classify('Who is the top scorer?')?.intent, 'top_scorer');
  assert.equal(classify('how many sixes so far')?.intent, 'sixes');
  assert.equal(classify('How has Menon done against Patil?')?.intent, 'batter_vs_bowler');
  assert.equal(classify('Who will win?'), null);
  assert.equal(classify('what is the weather tomorrow'), null);
});

test('Ask answers only from stored balls', () => {
  const top = answerFrom('top_scorer', [], data, match);
  assert.match(top.answer, /Karan Bhosale is the top scorer with 10 runs off 5 balls/);
  assert.equal(top.headline?.value, '10');
  const sixes = answerFrom('sixes', [], data, match);
  assert.match(sixes.answer, /1 six in this match/);
  assert.ok(sixes.evidence.every((e) => e.v === '6'), 'evidence is the balls behind the number');
  const none = answerFrom('batter_runs', ['Arjun Menon'], data, match);
  assert.match(none.answer, /nothing in this match yet/);
  assert.doesNotMatch(none.answer, /\d/, 'no number invented when there is no data');
});

test('Ask refuses what the data cannot answer', async () => {
  for (const q of ['Who will win?', 'Will Menon score a century?', 'What is the weather like?']) {
    const r = await askMatch(q, data, match);
    assert.equal(r.refused, true, q);
    assert.equal(r.answer, REFUSAL);
  }
});

test('simulator is a function of stored balls: resuming mid-over continues the same over', () => {
  const rng = () => 0.5;
  const first = nextBall([], match, rng);
  assert.equal(first.over, 1);
  const resumed = nextBall(data.slice(0, 3), match, rng);
  assert.equal(resumed.over, 1);
  assert.equal(resumed.striker, 'Karan Bhosale');
});
