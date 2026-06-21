import { describe, it, expect, beforeAll } from "vitest";
import sharp from "sharp";
import { createDecipheriv } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { notarizeCapture } from "../src/services/notarize.js";
import { initDb } from "../src/db/schema.js";
import { LocalFsStorage } from "../src/adapters/storage.js";
import { LocalHeuristicSniffer } from "../src/adapters/sniffer.js";
import { loadConfig } from "../src/config.js";
import { sha256Hex } from "@truecap/core";
import { computeLeaf } from "@truecap/core/merkle";

const img = () =>
  sharp({ create: { width: 16, height: 16, channels: 3, background: { r: 10, g: 20, b: 30 } } })
    .png()
    .toBuffer();

describe("notarizeCapture", () => {
  let adapters: { storage: LocalFsStorage; sniffer: LocalHeuristicSniffer };
  const cfg = loadConfig({ OG_ENABLED: "false", STORE_BLOB: "true" });

  beforeAll(() => {
    const dir = mkdtempSync(join(tmpdir(), "tc-notz-"));
    adapters = { storage: new LocalFsStorage(join(dir, "storage")), sniffer: new LocalHeuristicSniffer() };
  });

  it("hashes, sniffs, encrypts, stores, and inserts a pending capture", async () => {
    const db = initDb(":memory:");
    const data = new Uint8Array(await img());
    const res = await notarizeCapture({
      data,
      meta: { kind: "image", source: "imported" },
      adapters,
      cfg,
      db,
    });

    expect(res.contentHash).toBe(sha256Hex(data));
    expect(res.leaf).toBe(computeLeaf(res.contentHash, res.metadataHash));
    expect(["native", "imported", "recapture"]).toContain(res.tier);
    expect(res.decryptionKey).toMatch(/.+/);
    expect(res.storageUri).toMatch(/^local:\/\//);

    const row: any = db.prepare("SELECT * FROM captures WHERE id = ?").get(res.id);
    expect(row).toBeTruthy();
    expect(row.batch_id).toBeNull();
    expect(row.content_hash).toBe(res.contentHash);
    expect(row.leaf).toBe(res.leaf);
    db.close();
  });

  it("stored blob decrypts back to the original with the returned key", async () => {
    const db = initDb(":memory:");
    const data = new Uint8Array(await img());
    const res = await notarizeCapture({
      data,
      meta: { kind: "image", source: "imported" },
      adapters,
      cfg,
      db,
    });
    const buf = Buffer.from(await adapters.storage.get(res.storageUri!));
    const nonce = buf.subarray(0, 12);
    const tag = buf.subarray(12, 28);
    const ct = buf.subarray(28);
    const decipher = createDecipheriv("chacha20-poly1305", Buffer.from(res.decryptionKey, "base64"), nonce, {
      authTagLength: 16,
    });
    decipher.setAuthTag(tag);
    const plain = Buffer.concat([decipher.update(ct), decipher.final()]);
    expect(plain.equals(Buffer.from(data))).toBe(true);
    db.close();
  });

  it("skips blob storage when STORE_BLOB is false", async () => {
    const db = initDb(":memory:");
    const noBlobCfg = loadConfig({ OG_ENABLED: "false", STORE_BLOB: "false" });
    const res = await notarizeCapture({
      data: new Uint8Array(await img()),
      meta: { kind: "image", source: "imported" },
      adapters,
      cfg: noBlobCfg,
      db,
    });
    expect(res.storageUri).toBeNull();
    db.close();
  });
});
