import { readdir, readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { createPool, withTransaction, type Db } from './pool.js';

const MIGRATIONS_DIR = new URL('../../migrations/', import.meta.url);

export async function migrate(db: Db): Promise<string[]> {
  return withTransaction(db, async (tx) => {
    // Only one instance migrates at a time.
    await tx.query('SELECT pg_advisory_xact_lock(724001)');
    await tx.query(
      'CREATE TABLE IF NOT EXISTS migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())',
    );
    const { rows } = await tx.query<{ name: string }>('SELECT name FROM migrations');
    const applied = new Set(rows.map((row) => row.name));
    const pending = (await readdir(MIGRATIONS_DIR)).filter((f) => f.endsWith('.sql') && !applied.has(f)).sort();

    for (const file of pending) {
      await tx.query(await readFile(new URL(file, MIGRATIONS_DIR), 'utf8'));
      await tx.query('INSERT INTO migrations (name) VALUES ($1)', [file]);
    }
    return pending;
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const db = createPool(process.env.DATABASE_URL ?? '');
  const applied = await migrate(db);
  console.log(applied.length ? `Applied: ${applied.join(', ')}` : 'Nothing to migrate');
  await db.end();
}
