export type TrustTier = "native" | "imported" | "recapture";
export type CaptureKind = "image" | "audio" | "text" | "video";
export type Hex = `0x${string}`;

export interface SnifferScores {
  /** 0..1 — likelihood the image is AI/diffusion-generated */
  diffusion: number;
  /** 0..1 — likelihood of a cloned/synthetic voice */
  voiceClone: number;
  /** 0..1 — likelihood of a photo-of-a-screen / re-capture */
  screenRecapture: number;
  /** 0..1 — likelihood of an edited screenshot (text/region tampering) */
  textEdit: number;
}

export interface SnifferResult {
  verdict: "clean" | "suspicious" | "fake";
  scores: SnifferScores;
  /** Explainable features that fed the verdict (entropy, ELA residual, etc.) */
  signals: Record<string, number | string>;
  modelId: string;
  provider: "local" | "og-compute-router" | "og-compute-sdk";
  /** true only when a 0G Compute TEE signature was verified */
  teeVerified: boolean;
  attestation?: string;
}

/**
 * The exact object whose canonical JSON is hashed into `metadataHash`.
 * Keep this minimal and deterministic — transient sniffer signals are excluded.
 *
 * Phase 2: the `native` (extension) tier binds provenance fields into the hash
 * (and thus the on-chain leaf). They are optional so imported captures produce
 * byte-identical metadata to Phase 1 (JSON.stringify drops undefined keys).
 */
export interface CaptureMetadata {
  kind: CaptureKind;
  source: "native" | "imported";
  tier: TrustTier;
  capturedAt: number;
  perceptualHash: string | null;
  storageUri: string | null;
  sniffer: {
    verdict: SnifferResult["verdict"];
    scores: SnifferScores;
    modelId: string;
    teeVerified: boolean;
  };
  /** Page the capture came from (native tier only). */
  url?: string;
  /** Page/tab title at capture time (native tier only). */
  title?: string;
  /** Ed25519 public key of the signing extension instance (native tier only). */
  extensionPubKey?: string;
  /** True only when a valid extension signature was verified (native tier only). */
  attested?: boolean;
}
