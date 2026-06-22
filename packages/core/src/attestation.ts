import type { Hex } from "./types.js";

/**
 * The fields an extension binds into its signature. The backend rebuilds the
 * exact same statement and verifies the signature against `extensionPubKey`.
 */
export interface CaptureAttestation {
  /** sha256 of the captured bytes, "0x" + 64 lowercase hex */
  contentHash: Hex;
  /** page URL the capture came from */
  url: string;
  /** page/tab title at capture time */
  title: string;
  /** ms epoch */
  capturedAt: number;
  /** the extension instance's Ed25519 public key, lowercase hex (no 0x) */
  extensionPubKey: string;
}

/**
 * Canonical attestation statement — THE single source of truth.
 *
 * The extension signs the UTF-8 bytes of this exact string; the backend rebuilds
 * it byte-for-byte and Ed25519-verifies. If these two ever drift by a single
 * character, every `native` capture silently downgrades to `imported`, so both
 * sides MUST import this function rather than re-implementing it.
 *
 * Versioned (`truecap.attestation.v1`) so the format can evolve without
 * silently validating against an old shape.
 */
export function attestationStatement(a: CaptureAttestation): string {
  return [
    "truecap.attestation.v1",
    a.contentHash.toLowerCase(),
    a.url,
    a.title,
    String(a.capturedAt),
    a.extensionPubKey.toLowerCase(),
  ].join("\n");
}
