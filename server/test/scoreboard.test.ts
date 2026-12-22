import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nextBall } from '../src/sim/engine.js';
import { computeScoreboard, totalRuns, oversText } from '../src/scoreboard.js';
import type { Ball, MatchRow } from '../src/types.js';

const match: MatchRow = {
  id: 'demo', homeCode: 'KOC', awayCode: 'NAG', batFirst: 'NAG', status: 'live', startsAt: null, resultText: null,
};

// Small seeded generator so a failing run can be reproduced.
const seeded = (seed: number) => () => {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
};

function playGames(seed: number, deliveries: number): Ball[] {
  const rng = seeded(seed);
  const balls: Ball[] = [];
  for (let i = 0; i < deliveries; i++) {
    balls.push({ ...nextBall(balls, match, rng), seq: i + 1, matchId: 'demo', createdAt: new Date(0).toISOString() });
  }
  return balls;
}

test('scoreboard matches a hand count after every delivery across several games', () => {
  for (const seed of [1, 2, 3, 4, 5]) {
    const balls = playGames(seed, 900);
    for (let n = 1; n <= balls.length; n++) {
      const slice = balls.slice(0, n);
      const board = computeScoreboard(slice, match);
      const inn = slice.filter((b) => b.game === board.game && b.innings === board.innings);
      assert.equal(board.runs, inn.reduce((s, b) => s + totalRuns(b), 0));
      assert.equal(board.wickets, inn.filter((b) => b.wicket).length);
      const legal = inn.filter((b) => b.legal).length;
      assert.equal(board.legalBalls, legal);
      assert.equal(board.overs, oversText(legal));
      assert.ok(board.wickets <= 10 && legal <= 120);
    }
  }
});

test('sequence is gap free and innings alternate, games loop', () => {
  const balls = playGames(7, 1200);
  balls.forEach((b, i) => assert.equal(b.seq, i + 1));
  const games = new Set(balls.map((b) => b.game));
  assert.ok(games.size >= 2, 'demo should loop into a second game');
  const first = balls.filter((b) => b.game === 1);
  assert.ok(first.some((b) => b.innings === 2));
  assert.equal(computeScoreboard(balls.filter((b) => b.game === 1), match).complete, true);
});

test('wides and no-balls never count as legal deliveries', () => {
  const balls = playGames(11, 400);
  for (const b of balls) {
    if (b.extraType === 'wd' || b.extraType === 'nb') assert.equal(b.legal, false);
    else assert.equal(b.legal, true);
  }
});

test('chase ends the moment the target is passed', () => {
  const balls = playGames(3, 700).filter((b) => b.game === 1);
  const second = balls.filter((b) => b.innings === 2);
  const target = balls.filter((b) => b.innings === 1).reduce((s, b) => s + totalRuns(b), 0) + 1;
  let run = 0;
  second.forEach((b, i) => {
    assert.ok(run < target, `ball ${i} bowled after target reached`);
    run += totalRuns(b);
  });
});
