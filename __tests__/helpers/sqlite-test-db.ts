import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { drizzle } from 'drizzle-orm/expo-sqlite';
import type { SQLiteDatabase } from 'expo-sqlite';
import type { HearthDatabase } from '../../src/db/client';
import * as schema from '../../src/db/schema';

type PrimitiveParam = string | number | null | Uint8Array;

function normalizeParams(params: unknown[]): PrimitiveParam[] {
  return params.map((value) => {
    if (value === undefined || value === null) {
      return null;
    }
    if (typeof value === 'boolean') {
      return value ? 1 : 0;
    }
    if (
      typeof value === 'string' ||
      typeof value === 'number' ||
      value instanceof Uint8Array
    ) {
      return value;
    }
    return String(value);
  });
}

/**
 * Creates a real in-memory SQLite database using Node 22's built-in
 * `node:sqlite`, executes the bundled Drizzle `.sql` migration, and wraps it
 * in the `ExpoSQLiteDatabase` interface for deterministic repository/sync tests.
 */
export function createTestSqliteDb(): {
  readonly db: HearthDatabase;
  readonly sqlite: Pick<SQLiteDatabase, 'execSync'>;
  readonly raw: DatabaseSync;
  close: () => void;
} {
  const raw = new DatabaseSync(':memory:');
  raw.exec('PRAGMA journal_mode = WAL;');
  raw.exec('PRAGMA foreign_keys = OFF;');

  const journalPath = path.resolve(__dirname, '../../drizzle/meta/_journal.json');
  const journal = JSON.parse(fs.readFileSync(journalPath, 'utf8')) as {
    entries: { tag: string }[];
  };
  for (const entry of journal.entries) {
    const migrationPath = path.resolve(__dirname, `../../drizzle/${entry.tag}.sql`);
    const migrationSql = fs.readFileSync(migrationPath, 'utf8');
    for (const statement of migrationSql.split('--> statement-breakpoint')) {
      const trimmed = statement.trim();
      if (trimmed.length > 0) {
        raw.exec(trimmed);
      }
    }
  }

  const adapter = {
    execSync(sqlText: string): void {
      raw.exec(sqlText);
    },
    prepareSync(sqlText: string) {
      const stmt = raw.prepare(sqlText) as ReturnType<DatabaseSync['prepare']> & {
        setReturnArrays?: (enabled: boolean) => void;
      };
      return {
        executeSync(params: unknown[] = []) {
          stmt.setReturnArrays?.(false);
          const normalized = normalizeParams(params);
          const trimmed = sqlText.trimStart().toUpperCase();
          const isSelect =
            trimmed.startsWith('SELECT') ||
            trimmed.startsWith('WITH') ||
            trimmed.startsWith('PRAGMA');

          if (isSelect) {
            const rows = stmt.all(...normalized) as Record<string, unknown>[];
            return {
              changes: 0,
              lastInsertRowId: 0,
              getAllSync: () => rows,
              getFirstSync: () => rows[0] ?? null,
            };
          }

          const info = stmt.run(...normalized);
          return {
            changes: Number(info.changes),
            lastInsertRowId: Number(info.lastInsertRowid),
            getAllSync: () => [],
            getFirstSync: () => null,
          };
        },
        executeForRawResultSync(params: unknown[] = []) {
          const normalized = normalizeParams(params);
          if (typeof stmt.setReturnArrays === 'function') {
            stmt.setReturnArrays(true);
            const values = stmt.all(...normalized) as unknown as unknown[][];
            stmt.setReturnArrays(false);
            return {
              getAllSync: () => values,
            };
          }
          const rows = stmt.all(...normalized) as Record<string, unknown>[];
          const values = rows.map((row) => Object.values(row));
          return {
            getAllSync: () => values,
          };
        },
      };
    },
  };

  const db = drizzle(adapter as unknown as SQLiteDatabase, { schema });

  return {
    db,
    sqlite: adapter,
    raw,
    close: () => raw.close(),
  };
}
