import { sha256 } from "@noble/hashes/sha2";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils";
import type { CaptureMetadata, Hex } from "./types.js";

/** SHA-256 of `bytes`, formatted as `0x` + 64 lowercase hex chars. */
export function sha256Hex(bytes: Uint8Array): Hex {
  return ("0x" + bytesToHex(sha256(bytes))) as Hex;
}

/**
 * Deterministic JSON: object keys are sorted recursively (including inside
 * arrays of objects). This is the canonical preimage for `metadataHash`.
 */
export function canonicalJSONStringify(value: unknown): string {
  return JSON.stringify(sortDeep(value));
}

function sortDeep(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(sortDeep);
  if (v && typeof v === "object") {
    const src = v as Record<string, unknown>;
    return Object.keys(src)
      .sort()
      .reduce<Record<string, unknown>>((acc, k) => {
        acc[k] = sortDeep(src[k]);
        return acc;
      }, {});
  }
  return v;
}

/** sha256 over the canonical JSON of the capture metadata. */
export function metadataHash(meta: CaptureMetadata): Hex {
  return sha256Hex(utf8ToBytes(canonicalJSONStringify(meta)));
}
