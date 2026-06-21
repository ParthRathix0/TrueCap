import { buildTree } from "@truecap/core/merkle";
import type { Hex } from "@truecap/core";
import type { DB } from "../db/schema.js";
import type { Adapters } from "../adapters/factory.js";
import type { Config } from "../config.js";

export interface WorkerDeps {
  db: DB;
  adapters: Adapters;
  cfg: Config;
}

interface CaptureRow {
  id: string;
  content_hash: string;
  metadata_hash: string;
  leaf: string;
}

/**
 * Anchor one batch of pending captures. Builds an OZ Merkle tree, uploads a
 * public manifest, anchors the root on chain, then persists the batch (with the
 * serialized tree for later proof regeneration) and back-fills the captures.
 * Returns the number of captures anchored (0 if none pending).
 */
export async function runBatchTick(deps: WorkerDeps): Promise<number> {
  const { db, adapters, cfg } = deps;
  const rows = db
    .prepare("SELECT id, content_hash, metadata_hash, leaf FROM captures WHERE batch_id IS NULL ORDER BY created_at ASC LIMIT ?")
    .all(cfg.batchMaxSize) as CaptureRow[];
  if (rows.length === 0) return 0;

  const values: Array<[Hex, Hex]> = rows.map((r) => [r.content_hash as Hex, r.metadata_hash as Hex]);
  const tree = buildTree(values);

  const manifest = Buffer.from(
    JSON.stringify({
      root: tree.root,
      leaves: rows.map((r, i) => ({
        id: r.id,
        contentHash: r.content_hash,
        metadataHash: r.metadata_hash,
        leaf: r.leaf,
        index: i,
      })),
      anchoredAt: Date.now(),
    }),
  );
  const storageUri = await adapters.storage.put(manifest, `batch-${Date.now()}.json`);

  const { batchId, txHash, blockNumber, blockTs } = await adapters.chain.anchorBatch(
    tree.root,
    rows.length,
    storageUri,
  );

  db.prepare(
    `INSERT INTO batches (batch_id, merkle_root, tx_hash, block_number, block_ts, leaf_count, storage_uri, tree_json, anchored_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(batchId, tree.root, txHash, blockNumber, blockTs, rows.length, storageUri, JSON.stringify(tree.dump()), Date.now());

  const upd = db.prepare("UPDATE captures SET batch_id = ?, merkle_index = ?, tx_hash = ? WHERE id = ?");
  db.transaction(() => {
    rows.forEach((r, i) => upd.run(batchId, i, txHash, r.id));
  })();

  console.log(`✅ Batch ${batchId} anchored (${rows.length} captures), tx ${txHash}`);
  return rows.length;
}

/** Start the periodic batch worker. Errors are caught so the loop survives. */
export function startBatchWorker(deps: WorkerDeps): NodeJS.Timeout {
  console.log(`⏱  Batch worker: every ${deps.cfg.batchIntervalMs}ms, max ${deps.cfg.batchMaxSize}`);
  const handle = setInterval(() => {
    runBatchTick(deps).catch((e) => console.error("batch worker error:", e));
  }, deps.cfg.batchIntervalMs);
  handle.unref();
  return handle;
}
