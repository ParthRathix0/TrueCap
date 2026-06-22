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
import { verifyAttestation } from "./attestation.js";

export interface NotarizeInput {
  data: Uint8Array;
  meta: {
    kind: CaptureKind;
    source: "native" | "imported";
    capturedAt?: number;
    perceptualHash?: string | null;
    // Phase 2 (native tier)
    url?: string;
    title?: string;
    extensionPubKey?: string;
    deviceAttestation?: string;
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
  /** Whether a valid extension signature was verified (native captures only). */
  attested: boolean;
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
  const capturedAt = meta.capturedAt ?? Date.now();

  // 1. Authoritative content hash (recomputed from the bytes — never trusted from the client).
  const contentHash = sha256Hex(data);

  // 2. Native-tier attestation: a valid Ed25519 signature, by the embedded
  //    pubkey, over the canonical statement bound to THIS contentHash.
  let attested = false;
  if (
    meta.source === "native" &&
    meta.extensionPubKey &&
    meta.deviceAttestation &&
    meta.url !== undefined &&
    meta.title !== undefined
  ) {
    attested = await verifyAttestation({
      contentHash,
      url: meta.url,
      title: meta.title,
      capturedAt,
      extensionPubKey: meta.extensionPubKey,
      deviceAttestation: meta.deviceAttestation,
    });
  }

  // 3. Tamper sniff + trust tier. `native` only survives a valid attestation;
  //    otherwise it falls back to `imported` (and the sniffer can still force
  //    `recapture`).
  const sniffer = await adapters.sniffer.analyze(data, meta.kind);
  const effectiveSource = meta.source === "native" && attested ? "native" : "imported";
  const tier = tierFrom(sniffer, effectiveSource);

  // 4. Encrypt with a fresh random key (ChaCha20-Poly1305 AEAD).
  const key = randomBytes(32);
  const nonce = randomBytes(12);
  const cipher = createCipheriv("chacha20-poly1305", key, nonce, { authTagLength: 16 });
  const ciphertext = Buffer.concat([cipher.update(Buffer.from(data)), cipher.final()]);
  const tag = cipher.getAuthTag();
  const blob = Buffer.concat([nonce, tag, ciphertext]);

  // 5. Optionally store the encrypted blob.
  const storageUri = cfg.storeBlob
    ? await adapters.storage.put(blob, `${contentHash.slice(2, 10)}.enc`)
    : null;

  // 6. Canonical metadata → metadataHash → leaf. Provenance fields are bound
  //    into the hash (and thus the on-chain leaf) ONLY for verified native
  //    captures, so imported captures stay byte-identical to Phase 1.
  const metaObj: CaptureMetadata = {
    kind: meta.kind,
    source: effectiveSource,
    tier,
    capturedAt,
    perceptualHash: meta.perceptualHash ?? null,
    storageUri,
    sniffer: {
      verdict: sniffer.verdict,
      scores: sniffer.scores,
      modelId: sniffer.modelId,
      teeVerified: sniffer.teeVerified,
    },
  };
  if (attested) {
    metaObj.url = meta.url;
    metaObj.title = meta.title;
    metaObj.extensionPubKey = meta.extensionPubKey!.toLowerCase();
    metaObj.attested = true;
  }
  const metadataHash = computeMetadataHash(metaObj);
  const leaf = computeLeaf(contentHash, metadataHash);
  const id = randomBytes(16).toString("hex");

  // 7. Persist as pending.
  db.prepare(
    `INSERT INTO captures (id, content_hash, perceptual_hash, metadata_hash, leaf, storage_uri, kind, trust_tier, sniffer_result, created_at, source_url, source_title, attested)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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
    attested ? meta.url : null,
    attested ? meta.title : null,
    attested ? 1 : null,
  );

  return {
    id,
    contentHash,
    metadataHash,
    leaf,
    tier,
    attested,
    sniffer,
    storageUri,
    decryptionKey: Buffer.from(key).toString("base64"),
    status: "pending_anchor",
    pollUrl: `/api/verify/${id}`,
  };
}
