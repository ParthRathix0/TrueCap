import * as ed from "@noble/ed25519";
import { attestationStatement, type CaptureAttestation } from "@truecap/core";

export interface VerifyAttestationInput extends CaptureAttestation {
  /** base64 Ed25519 signature produced by the extension */
  deviceAttestation: string;
}

/**
 * Verify that `deviceAttestation` is a valid Ed25519 signature, by
 * `extensionPubKey`, over the canonical statement built from the *same* fields.
 *
 * Returns false (never throws) on any malformed input, so a bad attestation
 * cleanly downgrades the capture to `imported` instead of failing the request.
 */
export async function verifyAttestation(input: VerifyAttestationInput): Promise<boolean> {
  try {
    const msg = new TextEncoder().encode(attestationStatement(input));
    const sig = Uint8Array.from(Buffer.from(input.deviceAttestation, "base64"));
    return await ed.verifyAsync(sig, msg, input.extensionPubKey.toLowerCase());
  } catch {
    return false;
  }
}
