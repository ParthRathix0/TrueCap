import { describe, it, expect } from "vitest";
import { attestationStatement, type CaptureAttestation } from "../src/index.js";

const base: CaptureAttestation = {
  contentHash: "0xAABB" as `0x${string}`,
  url: "https://example.com/p",
  title: "A Title",
  capturedAt: 1750000000000,
  extensionPubKey: "DEADbeef",
};

describe("attestationStatement", () => {
  it("is versioned and deterministic", () => {
    const s = attestationStatement(base);
    expect(s.startsWith("truecap.attestation.v1\n")).toBe(true);
    expect(attestationStatement(base)).toBe(s);
  });

  it("lowercases the content hash and public key (case-insensitive binding)", () => {
    const s = attestationStatement(base);
    expect(s).toContain("0xaabb");
    expect(s).toContain("deadbeef");
    expect(s).not.toContain("AABB");
    expect(s).not.toContain("DEADbeef");
  });

  it("changes when any field changes", () => {
    const ref = attestationStatement(base);
    expect(attestationStatement({ ...base, url: "https://evil.com" })).not.toBe(ref);
    expect(attestationStatement({ ...base, title: "Other" })).not.toBe(ref);
    expect(attestationStatement({ ...base, capturedAt: base.capturedAt + 1 })).not.toBe(ref);
    expect(attestationStatement({ ...base, contentHash: "0xccdd" as `0x${string}` })).not.toBe(ref);
  });
});
