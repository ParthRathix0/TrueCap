import { describe, it, expect } from "vitest";
import { initDb } from "../src/db/schema.js";

describe("initDb", () => {
  it("creates captures + batches tables (incl. tree_json) in :memory:", () => {
    const db = initDb(":memory:");
    const tables = db
      .prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name")
      .all()
      .map((r: any) => r.name);
    expect(tables).toContain("captures");
    expect(tables).toContain("batches");

    const batchCols = db.prepare("PRAGMA table_info(batches)").all().map((r: any) => r.name);
    expect(batchCols).toContain("tree_json");

    // round-trip insert/select on captures
    db.prepare(
      `INSERT INTO captures (id, content_hash, metadata_hash, leaf, kind, trust_tier, created_at)
       VALUES (?,?,?,?,?,?,?)`,
    ).run("id1", "0xaa", "0xbb", "0xcc", "image", "imported", 1);
    const row: any = db.prepare("SELECT * FROM captures WHERE id=?").get("id1");
    expect(row.batch_id).toBeNull();
    expect(row.trust_tier).toBe("imported");
    db.close();
  });
});
