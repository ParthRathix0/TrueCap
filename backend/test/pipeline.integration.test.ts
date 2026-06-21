import { describe, it, expect } from "vitest";
import request from "supertest";
import sharp from "sharp";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createApp } from "../src/index.js";
import { initDb } from "../src/db/schema.js";
import { LocalFsStorage } from "../src/adapters/storage.js";
import { LocalHeuristicSniffer } from "../src/adapters/sniffer.js";
import { MockChainAdapter } from "../src/adapters/chain.js";
import { notarizeCapture } from "../src/services/notarize.js";
import { runBatchTick } from "../src/workers/batchAnchor.js";
import { loadConfig } from "../src/config.js";

const img = (seed: number) =>
  sharp({ create: { width: 16, height: 16, channels: 3, background: { r: seed, g: (seed * 2) % 255, b: (seed * 3) % 255 } } })
    .png()
    .toBuffer();

describe("pipeline integration", () => {
  it("notarize x3 -> batch tick -> anchored + verifiable inclusion", async () => {
    const dir = mkdtempSync(join(tmpdir(), "tc-pipe-"));
    const cfg = loadConfig({ OG_ENABLED: "false", STORE_BLOB: "true", BATCH_MAX_SIZE: "512" });
    const db = initDb(":memory:");
    const adapters = {
      storage: new LocalFsStorage(join(dir, "storage")),
      sniffer: new LocalHeuristicSniffer(),
      chain: new MockChainAdapter(),
    };
    const app = createApp({ adapters, cfg, db });

    const captures = [];
    for (const seed of [11, 22, 33]) {
      captures.push(
        await notarizeCapture({
          data: new Uint8Array(await img(seed)),
          meta: { kind: "image", source: "imported" },
          adapters,
          cfg,
          db,
        }),
      );
    }

    // pending before anchoring
    const pend = await request(app).get(`/api/verify/${captures[0].id}`);
    expect(pend.body.status).toBe("pending_anchor");

    const anchored = await runBatchTick({ db, adapters, cfg });
    expect(anchored).toBe(3);

    // each capture is now anchored with a proof
    const r0 = await request(app).get(`/api/verify/${captures[0].id}`);
    expect(r0.body.status).toBe("anchored");
    expect(Array.isArray(r0.body.proof)).toBe(true);
    expect(r0.body.merkleRoot).toMatch(/^0x[0-9a-f]{64}$/);
    expect(r0.body.batchId).toBe(0);

    // on-chain (mock) inclusion check succeeds
    const chk = await request(app)
      .post("/api/verify/check")
      .send({ id: captures[1].id, contentHash: captures[1].contentHash });
    expect(chk.body.ok).toBe(true);
    expect(chk.body.anchoredAt).toBeGreaterThan(0);

    // a tampered content hash is rejected
    const bad = await request(app)
      .post("/api/verify/check")
      .send({ id: captures[1].id, contentHash: "0x" + "00".repeat(32) });
    expect(bad.body.ok).toBe(false);
    expect(bad.body.reason).toBe("hash_mismatch");

    db.close();
  });
});
