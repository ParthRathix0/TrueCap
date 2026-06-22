import Database from "better-sqlite3";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";

export type DB = Database.Database;

/**
 * Open (and migrate) the TrueCap SQLite database.
 * Pass ":memory:" in tests. The schema matches design spec §6.6, including
 * `batches.tree_json` so any leaf's Merkle proof can be regenerated on demand.
 */
export function initDb(path: string): DB {
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
  const db = new Database(path);
  db.pragma("journal_mode = WAL");
  db.exec(`
    CREATE TABLE IF NOT EXISTS captures (
      id              TEXT PRIMARY KEY,
      content_hash    TEXT NOT NULL,
      perceptual_hash TEXT,
      metadata_hash   TEXT NOT NULL,
      leaf            TEXT NOT NULL,
      storage_uri     TEXT,
      kind            TEXT NOT NULL,
      trust_tier      TEXT NOT NULL,
      sniffer_result  TEXT,
      created_at      INTEGER NOT NULL,
      batch_id        INTEGER,
      merkle_index    INTEGER,
      tx_hash         TEXT
    );

    CREATE TABLE IF NOT EXISTS batches (
      batch_id      INTEGER PRIMARY KEY,
      merkle_root   TEXT NOT NULL,
      tx_hash       TEXT NOT NULL,
      block_number  INTEGER NOT NULL,
      block_ts      INTEGER NOT NULL,
      leaf_count    INTEGER NOT NULL,
      storage_uri   TEXT NOT NULL,
      tree_json     TEXT NOT NULL,
      anchored_at   INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_captures_batch ON captures(batch_id);
    CREATE INDEX IF NOT EXISTS idx_captures_hash  ON captures(content_hash);
  `);

  // Phase 2 (native tier) — idempotent migrations so existing dev DBs upgrade
  // in place. SQLite has no "ADD COLUMN IF NOT EXISTS", so we swallow the
  // duplicate-column error.
  for (const col of [
    "ALTER TABLE captures ADD COLUMN source_url TEXT",
    "ALTER TABLE captures ADD COLUMN source_title TEXT",
    "ALTER TABLE captures ADD COLUMN attested INTEGER", // 0/1, null for imported
  ]) {
    try {
      db.exec(col);
    } catch (e) {
      if (!String((e as Error).message).includes("duplicate column")) throw e;
    }
  }

  return db;
}
