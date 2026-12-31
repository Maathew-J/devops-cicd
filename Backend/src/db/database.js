import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { config } from '../config.js';

const dbDir = path.dirname(config.dbPath);
if (!fs.existsSync(dbDir)) {
  fs.mkdirSync(dbDir, { recursive: true });
}

export const db = new DatabaseSync(config.dbPath);

// Enable foreign keys and WAL mode for reliability & concurrency.
db.exec('PRAGMA foreign_keys = ON;');
db.exec('PRAGMA journal_mode = WAL;');

const schemaPath = path.join(path.dirname(fileURLToPath(import.meta.url)), 'schema.sql');

export function initSchema() {
  db.exec(fs.readFileSync(schemaPath, 'utf8'));

  // Safely migrate existing SQLite databases when new campaign columns are added
  const cols = new Set(
    db.prepare('PRAGMA table_info(campaigns)').all().map((c) => c.name)
  );
  const migrations = [
    ['targetAudiencesJson', "TEXT NOT NULL DEFAULT '[]'"],
    ['budgetType', "TEXT NOT NULL DEFAULT 'daily'"],
    ['manualBidAmount', 'REAL NOT NULL DEFAULT 0'],
    ['competitionLevel', "TEXT NOT NULL DEFAULT 'Medium'"],
    ['qualityScore', 'REAL'],
  ];
  for (const [col, def] of migrations) {
    if (!cols.has(col)) {
      db.exec(`ALTER TABLE campaigns ADD COLUMN ${col} ${def};`);
    }
  }
}

export function runInTransaction(fn) {
  db.exec('BEGIN;');
  try {
    const result = fn();
    db.exec('COMMIT;');
    return result;
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
}


