import { randomBytes, createCipheriv } from "node:crypto";
import {
  sha256Hex,
  metadataHash as computeMetadataHash,
  type CaptureKind,
  type CaptureMetadata,
  type Hex,
  type SnifferResult,
  type TrustTier,
} from "@truecap/core";
import { computeLeaf } from "@truecap/core/merkle";
import type { Config } from "../config.js";
import type { DB } from "../db/schema.js";
import type { StorageAdapter } from "../adapters/storage.js";
import type { SnifferProvider } from "../adapters/sniffer.js";
import { tierFrom } from "../adapters/sniffer.js";

export interface NotarizeInput {
  data: Uint8Array;
  meta: {
    kind: CaptureKind;
    source: "native" | "imported";
    capturedAt?: number;
    perceptualHash?: string | null;
  };
  adapters: { storage: StorageAdapter; sniffer: SnifferProvider };
  cfg: Config;
  db: DB;
}

export interface NotarizeResult {
  id: string;
  contentHash: Hex;
  metadataHash: Hex;
  leaf: Hex;
  tier: TrustTier;
  sniffer: SnifferResult;
  storageUri: string | null;
  /** Base64 XChaCha20 key — returned once, never persisted. */
  decryptionKey: string;
  status: "pending_anchor";
  pollUrl: string;
}

/**
 * Full notarize pipeline (spec §6.3). Pure w.r.t. its injected adapters/db so it
 * is unit-testable without a server. Inserts a `pending` capture row.
 */
export async function notarizeCapture(input: NotarizeInput): Promise<NotarizeResult> {
  const { data, meta, adapters, cfg, db } = input;

  // 1. Authoritative content hash.
  const contentHash = sha256Hex(data);

  // 2. Tamper sniff + trust tier.
  const sniffer = await adapters.sniffer.analyze(data, meta.kind);
  const tier = tierFrom(sniffer, meta.source);

  // 3. Encrypt with a fresh random key (ChaCha20-Poly1305 AEAD).
  //    Blob layout: nonce(12) || authTag(16) || ciphertext. A unique key per
  //    capture makes the 96-bit random nonce collision-safe.
  const key = randomBytes(32);
  const nonce = randomBytes(12);
  const cipher = createCipheriv("chacha20-poly1305", key, nonce, { authTagLength: 16 });
  const ciphertext = Buffer.concat([cipher.update(Buffer.from(data)), cipher.final()]);
  const tag = cipher.getAuthTag();
  const blob = Buffer.concat([nonce, tag, ciphertext]);

  // 4. Optionally store the encrypted blob.
  const storageUri = cfg.storeBlob
    ? await adapters.storage.put(blob, `${contentHash.slice(2, 10)}.enc`)
    : null;

  // 5. Canonical metadata → metadataHash → leaf.
  const metaObj: CaptureMetadata = {
    kind: meta.kind,
    source: meta.source,
    tier,
    capturedAt: meta.capturedAt ?? Date.now(),
    perceptualHash: meta.perceptualHash ?? null,
    storageUri,
    sniffer: {
      verdict: sniffer.verdict,
      scores: sniffer.scores,
      modelId: sniffer.modelId,
      teeVerified: sniffer.teeVerified,
    },
  };
  const metadataHash = computeMetadataHash(metaObj);
  const leaf = computeLeaf(contentHash, metadataHash);
  const id = randomBytes(16).toString("hex");

  // 6. Persist as pending.
  db.prepare(
    `INSERT INTO captures (id, content_hash, perceptual_hash, metadata_hash, leaf, storage_uri, kind, trust_tier, sniffer_result, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    contentHash,
    meta.perceptualHash ?? null,
    metadataHash,
    leaf,
    storageUri,
    meta.kind,
    tier,
    JSON.stringify(sniffer),
    Date.now(),
  );

  return {
    id,
    contentHash,
    metadataHash,
    leaf,
    tier,
    sniffer,
    storageUri,
    decryptionKey: Buffer.from(key).toString("base64"),
    status: "pending_anchor",
    pollUrl: `/api/verify/${id}`,
  };
}
