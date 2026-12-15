import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { getPool, closePool, type DbClient } from './pool.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export function loadSchemaSql(): string {
  const candidates = [
    path.join(__dirname, 'schema.sql'),
    path.resolve(process.cwd(), 'src/db/schema.sql'),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return fs.readFileSync(candidate, 'utf-8');
    }
  }
  throw new Error('Could not locate schema.sql');
}

export async function runMigrations(db: DbClient = getPool()): Promise<void> {
  const sql = loadSchemaSql();
  await db.query(sql);
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);
if (isMain) {
  runMigrations()
    .then(async () => {
      console.log('DineCast database schema applied successfully.');
      await closePool();
    })
    .catch(async (err) => {
      console.error('Migration failed:', err);
      await closePool();
      process.exit(1);
    });
}
