import { describe, it, expect } from "vitest";
import * as ed from "@noble/ed25519";
import { bytesToHex } from "@noble/hashes/utils";
import { attestationStatement } from "@truecap/core";
import { verifyAttestation } from "../src/services/attestation.js";

async function signed() {
  const priv = ed.utils.randomPrivateKey();
  const pub = await ed.getPublicKeyAsync(priv);
  const extensionPubKey = bytesToHex(pub);
  const base = {
    contentHash: ("0x" + "a".repeat(64)) as `0x${string}`,
    url: "https://example.com/page",
    title: "Example Page",
    capturedAt: 1_750_000_000_000,
    extensionPubKey,
  };
  const sig = await ed.signAsync(new TextEncoder().encode(attestationStatement(base)), priv);
  return { base, deviceAttestation: Buffer.from(sig).toString("base64") };
}

describe("verifyAttestation", () => {
  it("accepts a valid signature over matching content", async () => {
    const { base, deviceAttestation } = await signed();
    expect(await verifyAttestation({ ...base, deviceAttestation })).toBe(true);
  });

  it("rejects a signature replayed onto different content", async () => {
    const { base, deviceAttestation } = await signed();
    const tampered = { ...base, contentHash: ("0x" + "b".repeat(64)) as `0x${string}` };
    expect(await verifyAttestation({ ...tampered, deviceAttestation })).toBe(false);
  });

  it("rejects edited metadata (title) after signing", async () => {
    const { base, deviceAttestation } = await signed();
    expect(await verifyAttestation({ ...base, title: "Edited", deviceAttestation })).toBe(false);
  });

  it("returns false (never throws) on garbage input", async () => {
    const { base } = await signed();
    expect(await verifyAttestation({ ...base, deviceAttestation: "not-base64-!!" })).toBe(false);
  });
});
