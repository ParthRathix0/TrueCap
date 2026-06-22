import { Router } from "express";
import { loadTree } from "@truecap/core/merkle";
import type { RouteDeps } from "./notarize.js";

interface CaptureRow {
  id: string;
  content_hash: string;
  metadata_hash: string;
  leaf: string;
  storage_uri: string | null;
  kind: string;
  trust_tier: string;
  sniffer_result: string | null;
  created_at: number;
  batch_id: number | null;
  merkle_index: number | null;
  tx_hash: string | null;
  // Phase 2 (native tier)
  source_url: string | null;
  source_title: string | null;
  attested: number | null;
}

interface BatchRow {
  batch_id: number;
  merkle_root: string;
  block_ts: number;
  tree_json: string;
}

export function makeVerifyRouter(deps: RouteDeps): Router {
  const { db, adapters } = deps;
  const router = Router();

  // Receipt by id (+ Merkle proof once anchored).
  router.get("/:id", (req, res) => {
    const row = db.prepare("SELECT * FROM captures WHERE id = ?").get(req.params.id) as CaptureRow | undefined;
    if (!row) return res.status(404).json({ error: "not found" });

    const sniffer = JSON.parse(row.sniffer_result || "{}");
    const provenance = {
      url: row.source_url,
      title: row.source_title,
      attested: row.attested === 1,
    };

    if (row.batch_id === null) {
      return res.json({
        id: row.id,
        status: "pending_anchor",
        contentHash: row.content_hash,
        metadataHash: row.metadata_hash,
        kind: row.kind,
        tier: row.trust_tier,
        sniffer,
        ...provenance,
        createdAt: row.created_at,
      });
    }

    const batch = db.prepare("SELECT * FROM batches WHERE batch_id = ?").get(row.batch_id) as BatchRow;
    const proof = loadTree(JSON.parse(batch.tree_json)).proofFor(row.merkle_index!);
    return res.json({
      id: row.id,
      status: "anchored",
      contentHash: row.content_hash,
      metadataHash: row.metadata_hash,
      leaf: row.leaf,
      storageUri: row.storage_uri,
      kind: row.kind,
      tier: row.trust_tier,
      sniffer,
      ...provenance,
      batchId: row.batch_id,
      merkleIndex: row.merkle_index,
      merkleRoot: batch.merkle_root,
      proof,
      txHash: row.tx_hash,
      anchoredAt: batch.block_ts,
      createdAt: row.created_at,
    });
  });

  // Belt-and-suspenders inclusion check (recomputes proof + on-chain verify).
  router.post("/check", async (req, res) => {
    const { id, contentHash } = req.body ?? {};
    const row = db.prepare("SELECT * FROM captures WHERE id = ?").get(id) as CaptureRow | undefined;
    if (!row) return res.status(404).json({ ok: false, reason: "not_found" });
    if (row.batch_id === null) return res.json({ ok: false, reason: "pending" });
    if (contentHash && String(row.content_hash).toLowerCase() !== String(contentHash).toLowerCase()) {
      return res.json({ ok: false, reason: "hash_mismatch" });
    }
    const batch = db.prepare("SELECT * FROM batches WHERE batch_id = ?").get(row.batch_id) as BatchRow;
    const proof = loadTree(JSON.parse(batch.tree_json)).proofFor(row.merkle_index!);
    const { ok, ts } = await adapters.chain.verifyInclusion(row.batch_id, row.content_hash, row.metadata_hash, proof);
    return res.json({ ok, anchoredAt: ts, txHash: row.tx_hash, tier: row.trust_tier });
  });

  return router;
}
