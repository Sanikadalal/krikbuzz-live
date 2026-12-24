# Architecture

```
 fans (Next.js, client rendered)
   │  REST (JWT)            │  WebSocket /ws?matchId&since
   ▼                        ▼
 ┌───────────────────── API process (Express + ws) ─────────────────────┐
 │ routes ── auth/roles ── predictions ── chat+moderation ── ask         │
 │                │                                                      │
 │         pipeline.publishBall:  store → broadcast ball → score →       │
 │                                settle predictions → AI commentary     │
 │ hub (rooms, replay)        simulator loop (advisory-lock leader)      │
 └───────────────────────────────┬───────────────────────────────────────┘
                                 ▼
                       Postgres (source of truth)
          Gemini → OpenAI-compatible fallback → template line (commentary, moderation, Ask intent)
```

## Data model

| Table | Notes |
| --- | --- |
| `users` | email, bcrypt hash, name, role (`fan`/`admin`). Role is re-read on every request. |
| `matches` | id, teams, batting order. `demo` is the simulated one. |
| `balls` | PK `(match_id, seq)`. Append-only. `seq` allocated under `pg_advisory_xact_lock`. Carries game, innings, over, striker, bowler, runs, extras, wicket, shot trace. |
| `commentary` | One row per ball. Plain line written at insert, upgraded by AI later. Never in the ball's critical path. |
| `predictions` | Unique per user, match, game, innings, over. Locked once a ball of that over exists. |
| `chat_messages`, `moderation_log` | Accepted messages, and every block with its reason. |
| `sim_state` | Pause, interval and restart flags for the simulator. |

## Key decisions and trade-offs

- **Scoreboard is a pure function of stored balls** (`computeScoreboard`). No counters in memory, so a restart or a second instance gives the same numbers. Cost: a read of the current game's balls per update; fine for a 40-over match, and cached per ball.
- **Replay then live, deduplicated by seq.** A fan who reconnects joins the room first, queues live messages, replays from `since`, then flushes. No gap, no repeat.
- **The simulator is its own loop**, stateless (each tick reads stored balls), and elected by `pg_try_advisory_lock`, so two API instances never double-bowl.
- **AI never decides numbers.** Ask uses the model only to classify the question into a whitelist of intents. Commentary lines are checked against the ball's facts. Everything has a non-AI fallback, a 2.5 s timeout, a per-minute call budget and a circuit breaker, so a dead provider only means plainer text.
- **Moderation is rules first, then AI**, and the rules verdict stands if the AI is down.
- **Demo loops by a `game` column** rather than deleting rows, and old games are pruned (12 kept) so a free-tier database does not fill.
- **Predictions:** only the open over (last ball's over + 1) can be called. Overs that can no longer happen are voided at settlement.

## What breaks first at 100,000 fans

1. **A single Node process holding every socket.** It is one event loop doing the JSON stringify and send for 100k sockets per ball. Fix: several hub instances behind a load balancer with Redis pub/sub between them (G1, not built), and stringify once per ball, which is already done.
2. **Per-connection replay reads.** A reconnect storm (a network blip, a deploy) makes thousands of fans query `balls since`. Fix: serve the recent tail of balls from memory or Redis, and only fall back to Postgres for older gaps.
3. **The in-memory chat rate limiter** is per process, so with more than one instance the 5-per-10-seconds limit is no longer exact. Fix: move it to Redis.
4. **Postgres connections and chat writes.** Chat volume at that size needs batching or a queue in front of the table.

The first thing to fall over is (1), with (2) making it worse exactly when a match gets exciting.

## Known limits

- `GET /balls?since=0` returns at most 5000 balls per call and sets `hasMore`.
- AI free tiers cannot cover a ball every 3 seconds all day, so most commentary is the plain line; the call budget decides which balls get an AI line.
- The admin "ms to fan out" figure is server-side send time, not time to a fan's screen.
