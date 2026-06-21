import { describe, it, expect } from "vitest";
import { sha256Hex } from "../lib/hash";
import { receiptToOnChainArgs } from "../lib/chain";

describe("web lib", () => {
  it("sha256Hex matches the known vector (consistent with @truecap/core)", () => {
    expect(sha256Hex(new TextEncoder().encode("abc"))).toBe(
      "0xba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });

  it("receiptToOnChainArgs returns null until anchored", () => {
    expect(
      receiptToOnChainArgs({ contentHash: "0xaa", metadataHash: "0xbb", batchId: undefined, proof: undefined }),
    ).toBeNull();
  });

  it("receiptToOnChainArgs maps an anchored receipt to verify args", () => {
    const args = receiptToOnChainArgs({
      contentHash: "0xaa",
      metadataHash: "0xbb",
      batchId: 0,
      proof: ["0xcc"],
    });
    expect(args).toEqual({ batchId: 0, contentHash: "0xaa", metadataHash: "0xbb", proof: ["0xcc"] });
  });
});
