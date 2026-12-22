import pg from 'pg';
import { config } from './config.js';

export const pool = new pg.Pool({ connectionString: config.databaseUrl, max: 10 });

export const q = <T extends pg.QueryResultRow = any>(text: string, params: unknown[] = []) =>
  pool.query<T>(text, params);

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id            SERIAL PRIMARY KEY,
  email         TEXT NOT NULL UNIQUE,
  name          TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role          TEXT NOT NULL DEFAULT 'fan' CHECK (role IN ('fan','admin')),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS matches (
  id          TEXT PRIMARY KEY,
  home_code   TEXT NOT NULL,
  away_code   TEXT NOT NULL,
  bat_first   TEXT NOT NULL,
  status      TEXT NOT NULL DEFAULT 'upcoming',
  starts_at   TIMESTAMPTZ,
  result_text TEXT
);

-- Append-only. The scoreboard is always derived from these rows.
CREATE TABLE IF NOT EXISTS balls (
  match_id    TEXT NOT NULL REFERENCES matches(id),
  seq         INTEGER NOT NULL,
  game        INTEGER NOT NULL,
  innings     INTEGER NOT NULL,
  over        INTEGER NOT NULL,
  legal       BOOLEAN NOT NULL,
  striker     TEXT NOT NULL,
  non_striker TEXT NOT NULL,
  bowler      TEXT NOT NULL,
  bat_runs    INTEGER NOT NULL,
  extra_type  TEXT,
  extra_runs  INTEGER NOT NULL DEFAULT 0,
  wicket      BOOLEAN NOT NULL DEFAULT false,
  dismissal   JSONB,
  shot_angle  INTEGER NOT NULL DEFAULT 0,
  shot_dist   REAL NOT NULL DEFAULT 0,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (match_id, seq)
);

-- One line per ball. Starts as a plain line, upgraded when the AI answers in time.
CREATE TABLE IF NOT EXISTS commentary (
  match_id   TEXT NOT NULL,
  seq        INTEGER NOT NULL,
  text       TEXT NOT NULL,
  source     TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (match_id, seq)
);

CREATE TABLE IF NOT EXISTS predictions (
  id         SERIAL PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id),
  match_id   TEXT NOT NULL REFERENCES matches(id),
  game       INTEGER NOT NULL,
  innings    INTEGER NOT NULL,
  over       INTEGER NOT NULL,
  bucket     TEXT NOT NULL CHECK (bucket IN ('0-5','6-10','11+')),
  points     INTEGER,
  actual     INTEGER,
  settled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, match_id, game, innings, over)
);

CREATE TABLE IF NOT EXISTS chat_messages (
  id         SERIAL PRIMARY KEY,
  match_id   TEXT NOT NULL REFERENCES matches(id),
  user_id    INTEGER NOT NULL REFERENCES users(id),
  text       TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS chat_by_match ON chat_messages (match_id, id DESC);

CREATE TABLE IF NOT EXISTS moderation_log (
  id         SERIAL PRIMARY KEY,
  match_id   TEXT NOT NULL,
  user_id    INTEGER,
  text       TEXT NOT NULL,
  reason     TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Simulator controls live in the database so a restart keeps them.
CREATE TABLE IF NOT EXISTS sim_state (
  match_id    TEXT PRIMARY KEY REFERENCES matches(id),
  paused      BOOLEAN NOT NULL DEFAULT false,
  interval_ms INTEGER NOT NULL DEFAULT 3000,
  restart_requested BOOLEAN NOT NULL DEFAULT false
);
`;

export async function migrate(): Promise<void> {
  await pool.query(SCHEMA);
}
