import { createApp } from './app.js';
import { env } from './config/env.js';
import { closePool, getPool } from './db/pool.js';
import { runMigrations } from './db/migrate.js';

const pool = getPool();
const app = createApp(pool);

const server = await runMigrations(pool).then(() =>
  app.listen(env.port, () => {
    console.log(`DineCast backend listening on http://localhost:${env.port}`);
  })
);

async function shutdown() {
  server.close(async () => {
    await closePool();
    process.exit(0);
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
