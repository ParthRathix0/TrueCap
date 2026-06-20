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
}
