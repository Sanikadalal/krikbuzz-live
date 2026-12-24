import http from 'node:http';
import cors from 'cors';
import express from 'express';
import { config } from './config.js';
import { migrate, pool, q } from './db.js';
import { seedUsers } from './auth.js';
import { hub } from './hub.js';
import { api } from './routes.js';
import { startSimulator } from './sim/loop.js';

async function seedMatches(): Promise<void> {
  await q(`INSERT INTO matches (id, home_code, away_code, bat_first, status) VALUES ('demo','KOC','NAG','NAG','live')
           ON CONFLICT (id) DO NOTHING`);
  await q(`INSERT INTO sim_state (match_id, paused, interval_ms) VALUES ('demo', false, $1) ON CONFLICT (match_id) DO NOTHING`, [config.sim.defaultIntervalMs]);
  // Placeholder fixtures so the matches screen has an Up next and a Finished list.
  await q(`INSERT INTO matches (id, home_code, away_code, bat_first, status, starts_at) VALUES
             ('fixture-1','NAG','KOC','NAG','upcoming', date_trunc('day', now() + interval '1 day') + interval '10 hours')
           ON CONFLICT (id) DO NOTHING`);
  await q(`INSERT INTO matches (id, home_code, away_code, bat_first, status, starts_at, result_text) VALUES
             ('fixture-0','KOC','NAG','KOC','finished', now() - interval '2 days', 'Kochi Tides won by 4 wickets')
           ON CONFLICT (id) DO NOTHING`);
}

async function main(): Promise<void> {
  await migrate();
  await seedMatches();
  await seedUsers();

  const app = express();
  app.set('trust proxy', 1);
  app.use(cors({ origin: config.corsOrigin === '*' ? true : config.corsOrigin.split(',') }));
  app.use(express.json({ limit: '16kb' }));
  app.use('/api', api);
  app.get('/', (_req, res) =>
    res.json({
      name: 'Krikbuzz Live API',
      status: 'ok',
      health: '/api/health',
      matches: '/api/matches',
      websocket: '/ws?matchId=demo&since=<seq>',
      note: 'This is the API. The match centre is the web app.',
    }));
  app.use((_req, res) => res.status(404).json({ error: 'not_found' }));

  const server = http.createServer(app);
  hub.attach(server);
  server.listen(config.port, () => console.log(`krikbuzz api on :${config.port}`));

  const stopSim = config.sim.enabled ? startSimulator('demo') : () => {};
  const shutdown = async () => {
    stopSim();
    server.close();
    await pool.end().catch(() => {});
    process.exit(0);
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

main().catch((e) => {
  console.error('fatal', e);
  process.exit(1);
});
