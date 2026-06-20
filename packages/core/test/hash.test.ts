import { describe, it, expect } from "vitest";
import { sha256Hex, canonicalJSONStringify, metadataHash } from "../src/index.js";
import type { CaptureMetadata } from "../src/index.js";

describe("sha256Hex", () => {
  it("hashes empty input to the known SHA-256 digest", () => {
    expect(sha256Hex(new Uint8Array())).toBe(
      "0xe3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
    );
  });
  it("hashes 'abc' to the known digest", () => {
    expect(sha256Hex(new TextEncoder().encode("abc"))).toBe(
      "0xba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });
});

describe("canonicalJSONStringify", () => {
  it("sorts keys recursively and is order-independent", () => {
    const a = canonicalJSONStringify({ b: 1, a: { d: 4, c: 3 } });
    const b = canonicalJSONStringify({ a: { c: 3, d: 4 }, b: 1 });
    expect(a).toBe(b);
    expect(a).toBe('{"a":{"c":3,"d":4},"b":1}');
  });
  it("sorts keys inside arrays of objects", () => {
    expect(canonicalJSONStringify([{ y: 2, x: 1 }])).toBe('[{"x":1,"y":2}]');
  });
});

describe("metadataHash", () => {
  it("is deterministic regardless of key insertion order", () => {
    const m1: CaptureMetadata = {
      kind: "image", source: "imported", tier: "imported", capturedAt: 1,
      perceptualHash: null, storageUri: null,
      sniffer: { verdict: "clean", scores: { diffusion: 0, voiceClone: 0, screenRecapture: 0, textEdit: 0 }, modelId: "x", teeVerified: false },
    };
    const m2: CaptureMetadata = {
      sniffer: { teeVerified: false, modelId: "x", scores: { textEdit: 0, screenRecapture: 0, voiceClone: 0, diffusion: 0 }, verdict: "clean" },
      storageUri: null, perceptualHash: null, capturedAt: 1, tier: "imported",
      source: "imported", kind: "image",
    } as CaptureMetadata;
    expect(metadataHash(m1)).toBe(metadataHash(m2));
    expect(metadataHash(m1)).toMatch(/^0x[0-9a-f]{64}$/);
  });
});
