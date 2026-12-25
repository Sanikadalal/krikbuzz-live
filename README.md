# Krikbuzz Live

A mobile-first live cricket match centre: live scoreboard, ball-by-ball feed with AI commentary, over-by-over predictions with a leaderboard, fan chat with AI moderation, and an "Ask the match" box that only answers from stored data.

A ball simulator drives an always-live demo match (`demo`, Kochi Tides v Nagpur Comets, both fictional) with a ball every 3 seconds, looping forever.

**Live:** https://krikbuzz.sanikadalal.xyz  ·  **API:** https://krikbuzz-api-4b9a.onrender.com  ·  **API health:** https://krikbuzz-api-4b9a.onrender.com/api/health

## Test logins

Demo-only accounts, created on boot from env vars.

| Role | Email | Password |
| --- | --- | --- |
| Fan | `fan@krikbuzz.test` | `sample-only` |
| Admin | `admin@krikbuzz.test` | `admin-sample-only` |

Public signup always creates a fan. Admin is seeded only.

## Run it locally

Needs Node 22+ and Postgres.

```bash
cp .env.example server/.env        # then fill in DATABASE_URL and JWT_SECRET
cd server && npm install && npm run dev    # API, WebSocket and simulator on :4000

cd web && npm install
echo NEXT_PUBLIC_API_URL=http://localhost:4000 > .env.local
npm run dev                                  # web on :3000
```

Tests: `cd server && npm test`. Latency and replay check against a running API: `npm run check:realtime` (add `API_URL=...` for a deployed one).

AI keys are optional. With none set, commentary falls back to plain template lines and Ask still works from its rules.

## Contract

`GET /api/health` · `POST /api/auth/signup` · `POST /api/auth/login` · `GET /api/matches` · `GET /api/matches/:id/balls?since=` · `WS /ws?matchId=&since=` · `POST /api/matches/:id/predictions` · `GET /api/matches/:id/leaderboard` · `POST /api/matches/:id/chat` · `POST /api/matches/:id/ask` · `POST /api/matches/:id/simulate` (admin).

Extras the UI uses: `GET /matches/:id`, `/scoreboard`, `/predictions/mine`, `/chat`, `/admin`.

## Feature status

| Item | Status |
| --- | --- |
| M1 Auth and roles, enforced on the server | Done |
| M2 Balls stored with a seq, scoreboard derived from them | Done |
| M3 WebSocket fan-out, reconnect replay in order | Done (p95 about 6 ms locally, 50 fans) |
| M4 Predictions, locking, scoring, live leaderboard | Done |
| M5 Chat, 5 per 10 s rate limit, moderation (422) | Done |
| M6a AI commentary, never blocking the feed | Done |
| M6b Ask the match, grounded, refuses what it can't answer | Done |
| M7 Responsive UI, loading/empty/error states, keyboard and screen reader basics | Done |
| G1 Redis pub/sub for two hub instances | Not done |
| G2 AI innings summary | Done: `GET /api/matches/:id/summary`. Three highlights are computed from stored balls; the model only words the headline and it is discarded if it adds a number not in the facts |
| Bonus: voice Ask | Done (browser speech recognition) |
| Bonus: wicket alerts | Done as browser notifications while the app is open in a background tab. Not server web-push, so nothing arrives with the browser closed |
| Bonus: offline PWA scorecard | Done: manifest plus a service worker that keeps the shell and last scoreboard (network first) |

## Walkthrough answers

- **How a reconnecting fan gets missed balls:** the client sends `since=<last seq>`. The server joins the fan to the room, queues live messages, replays stored balls after that seq in order, then flushes the queue skipping seqs already sent. See `server/src/hub.ts`.
- **How AI is stopped from inventing stats:** the model only picks a question type from a fixed list. Every number comes from code over stored balls and the answer is templated, with the evidence balls returned. Commentary lines that contain numbers not in the ball facts are discarded. See `server/src/ai/ask.ts` and `server/src/ai/commentary.ts`.
- **What breaks first at 100,000 fans:** see [ARCHITECTURE.md](ARCHITECTURE.md#what-breaks-first-at-100000-fans).

## AI usage log

**AI inside the product**

| Feature | Provider chain | What the AI is allowed to do |
|---|---|---|
| Ball commentary | Gemini, then an OpenAI-compatible fallback (OpenRouter), then a plain template line | Word one ball from that ball's data only. Never blocks the feed. |
| Ask the match | Same chain | Classify the question into an intent. Every number in the answer is computed by code over stored balls. Questions the data can't answer are refused. |
| Chat moderation | Same chain, plus a local word check | Flag abuse. Flagged messages get HTTP 422. |
| Innings summary | Same chain | Word one headline. The three highlights are computed from stored balls. |

Guardrails: `lineIsGrounded()` discards any AI line containing a number, ordinal or milestone word that is not in the supplied facts. There is a per-minute call budget and a circuit breaker, so a slow or failing provider falls through to the plain template and the feed never waits. On the free tier a good share of lines are plain template lines, and the summary panel says which kind it is showing.

**AI used while building**

An AI coding assistant helped write and refactor code, tests and docs in this repo, and drafted the first pass of several screens from the design. It was directed step by step, and each change was run, tested and reviewed before commit.

What was decided or fixed by hand:
- Stack, hosting (Render API, Neon database, Vercel web) and the free-provider AI chain.
- Using Neon's unpooled connection, because the simulator's leader lock needs a session-level connection.
- Chasing realtime latency from 1340 ms p95 down to about 220 ms (single-statement ball insert, API moved to Singapore), measured with `server/scripts/realtime-check.ts`.
- Rejecting AI-worded lines that invent numbers, and keeping all stats in code.
- Matching the Day design: shell width, time format, sign-in layout, and other fixes found by testing on a phone-sized screen.

## Deploy

1. **Database:** create a free Postgres on Neon or Supabase and copy its connection string. (Render's free Postgres expires after 30 days, so it isn't used.)
2. **API:** in Render, New → Blueprint, pick this repo. Fill `DATABASE_URL`, `CORS_ORIGIN` (the web URL) and the two AI keys. The schema is created on first boot.
3. **Web:** import the repo in Vercel with root directory `web`, and set `NEXT_PUBLIC_API_URL` to the Render URL.
4. **Keep it awake:** Render's free tier sleeps after 15 idle minutes, and the simulator sleeps with it. Point UptimeRobot or cron-job.org at `<api-url>/api/health` every 5 minutes.
5. **Check:** `API_URL=<api-url> npm run check:realtime` in `server/`.
