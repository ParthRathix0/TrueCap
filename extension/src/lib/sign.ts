import * as ed from "@noble/ed25519";
import { bytesToHex } from "@noble/hashes/utils";
import { attestationStatement, type CaptureAttestation } from "@truecap/core";
import { getStoredPrivKey, setStoredPrivKey } from "./storage.js";

export interface Keypair {
  privHex: string;
  pubHex: string;
}

/**
 * Load this extension instance's Ed25519 keypair, generating + persisting one
 * on first use. The private key lives in chrome.storage.local (extension-
 * sandboxed — NOT hardware-backed; see the honesty note in the UI).
 */
export async function getOrCreateKeypair(): Promise<Keypair> {
  let privHex = await getStoredPrivKey();
  if (!privHex) {
    const priv = ed.utils.randomPrivateKey();
    privHex = bytesToHex(priv);
    await setStoredPrivKey(privHex);
  }
  const priv = hexToBytes(privHex);
  const pub = await ed.getPublicKeyAsync(priv);
  return { privHex, pubHex: bytesToHex(pub) };
}

/**
 * Sign the canonical attestation statement. Returns a base64 signature the
 * backend verifies against `extensionPubKey`.
 */
export async function signAttestation(
  privHex: string,
  attestation: CaptureAttestation,
): Promise<string> {
  const msg = new TextEncoder().encode(attestationStatement(attestation));
  const sig = await ed.signAsync(msg, hexToBytes(privHex));
  return base64FromBytes(sig);
}

function hexToBytes(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

function base64FromBytes(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}
