import { sha256 } from "@noble/hashes/sha2";
import { bytesToHex } from "@noble/hashes/utils";
import type { Hex } from "@truecap/core";

/** sha256 of raw bytes → "0x" + 64 lowercase hex. Matches @truecap/core. */
export function sha256Hex(bytes: Uint8Array): Hex {
  return ("0x" + bytesToHex(sha256(bytes))) as Hex;
}

/** Decode a `data:` URL (e.g. from captureVisibleTab) to raw bytes. */
export function dataUrlToBytes(dataUrl: string): Uint8Array {
  const base64 = dataUrl.slice(dataUrl.indexOf(",") + 1);
  const bin = atob(base64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
