import { describe, it, expect } from "vitest";
import * as ed from "@noble/ed25519";
import { attestationStatement } from "@truecap/core";
import { signAttestation } from "../src/lib/sign.js";
import { bytesToHex } from "@noble/hashes/utils";

describe("signAttestation", () => {
  it("produces a signature that verifies against the same canonical statement", async () => {
    const priv = ed.utils.randomPrivateKey();
    const privHex = bytesToHex(priv);
    const pubHex = bytesToHex(await ed.getPublicKeyAsync(priv));

    const att = {
      contentHash: ("0x" + "c".repeat(64)) as `0x${string}`,
      url: "https://news.example/article",
      title: "Breaking",
      capturedAt: 1_750_000_000_000,
      extensionPubKey: pubHex,
    };

    const b64 = await signAttestation(privHex, att);
    const sig = Uint8Array.from(Buffer.from(b64, "base64"));
    const msg = new TextEncoder().encode(attestationStatement(att));

    expect(await ed.verifyAsync(sig, msg, pubHex)).toBe(true);
    // wrong content must NOT verify with the same signature
    const badMsg = new TextEncoder().encode(attestationStatement({ ...att, contentHash: ("0x" + "d".repeat(64)) as `0x${string}` }));
    expect(await ed.verifyAsync(sig, badMsg, pubHex)).toBe(false);
  });
});
