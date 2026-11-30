import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import postgres from 'postgres';

const MIGRATIONS_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../migrations');

async function ensureMigrationsTable(sql: postgres.Sql): Promise<void> {
  await sql`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version    TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      applied_by TEXT NOT NULL
    )
  `;
}

function getMigrationFiles(): string[] {
  return fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith('.sql'))
    .sort();
}

function parseSqlSection(content: string, direction: 'up' | 'down'): string {
  const downMarker = /^-- DOWN\s*$/m;
  const parts = content.split(downMarker);

  if (direction === 'up') {
    const upSection = (parts[0] ?? '').replace(/^-- UP\s*$/m, '').trim();
    if (!upSection) throw new Error('Empty or missing UP section');
    return upSection;
  }

  const downSection = (parts[1] ?? '').trim();
  if (!downSection) throw new Error('Empty or missing DOWN section');
  return downSection;
}

export async function runMigrations(
  connectionString: string,
  direction: 'up' | 'down' = 'up',
  steps = 999,
): Promise<void> {
  const sql = postgres(connectionString, { max: 1 });

  try {
    await ensureMigrationsTable(sql);
    const files = getMigrationFiles();

    if (direction === 'up') {
      const rows = await sql<{ version: string }[]>`
        SELECT version FROM schema_migrations
      `;
      const applied = new Set(rows.map((r) => r.version));

      for (const file of files) {
        const version = file.replace('.sql', '');
        if (applied.has(version)) continue;

        const content = fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf-8');
        const upSql = parseSqlSection(content, 'up');

        await sql.begin(async (tx) => {
          await tx.unsafe(upSql);
          await tx`
            INSERT INTO schema_migrations (version, applied_by)
            VALUES (${version}, 'runner')
          `;
        });

        console.log(`  applied  ${version}`);
      }
    } else {
      const rows = await sql<{ version: string }[]>`
        SELECT version FROM schema_migrations
        ORDER BY applied_at DESC
        LIMIT ${steps}
      `;

      for (const { version } of rows) {
        const file = files.find((f) => f.startsWith(version));
        if (!file) throw new Error(`Migration file not found for version: ${version}`);

        const content = fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf-8');
        const downSql = parseSqlSection(content, 'down');

        // Run DOWN outside a transaction first so table drops complete cleanly,
        // then remove the tracking row (schema_migrations should still exist;
        // 0001's DOWN intentionally does not drop it).
        await sql.unsafe(downSql);

        try {
          await sql`DELETE FROM schema_migrations WHERE version = ${version}`;
        } catch {
          // schema_migrations may have been dropped (e.g. full wipe) — that is fine.
        }

        console.log(`  rolled back  ${version}`);
      }
    }
  } finally {
    await sql.end();
  }
}

// ─── CLI entry point ────────────────────────────────────────────────────────

const isMain = process.argv[1] === fileURLToPath(import.meta.url);

if (isMain) {
  const direction = (process.argv[2] ?? 'up') as 'up' | 'down';
  const steps = process.argv[3] !== undefined ? parseInt(process.argv[3], 10) : 999;
  const connectionString = process.env['DATABASE_URL'];

  if (!connectionString) {
    console.error('DATABASE_URL environment variable is required');
    process.exit(1);
  }

  if (direction !== 'up' && direction !== 'down') {
    console.error(`Unknown direction "${direction}". Use "up" or "down".`);
    process.exit(1);
  }

  runMigrations(connectionString, direction, steps)
    .then(() => {
      console.log('done');
      process.exit(0);
    })
    .catch((err) => {
      console.error('migration failed:', err);
      process.exit(1);
    });
}
