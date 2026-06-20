import { describe, it, expect } from "vitest";
import { StandardMerkleTree } from "@openzeppelin/merkle-tree";
import { buildTree, loadTree, computeLeaf, verifyProof } from "../src/merkle.js";
import type { Hex } from "../src/index.js";

const c = (n: number) => ("0x" + n.toString(16).padStart(64, "0")) as Hex;
const values: Array<[Hex, Hex]> = [
  [c(1), c(2)],
  [c(3), c(4)],
  [c(5), c(6)],
  [c(7), c(8)],
];

describe("merkle", () => {
  it("produces a 32-byte root and non-empty proofs", () => {
    const t = buildTree(values);
    expect(t.root).toMatch(/^0x[0-9a-f]{64}$/);
    expect(t.proofFor(1).length).toBeGreaterThan(0);
  });

  it("computeLeaf is deterministic and matches the OZ leaf encoding", () => {
    const leafA = computeLeaf(values[2][0], values[2][1]);
    const leafB = computeLeaf(values[2][0], values[2][1]);
    expect(leafA).toBe(leafB);
    // Independently compute the OZ standard leaf hash for the same value.
    const ref = StandardMerkleTree.of([[values[2][0], values[2][1]]], ["bytes32", "bytes32"]);
    let refLeaf: string | undefined;
    for (const [, v] of ref.entries()) refLeaf = ref.leafHash(v);
    expect(leafA).toBe(refLeaf);
  });

  it("proofFor yields proofs OZ can verify against the root", () => {
    const t = buildTree(values);
    expect(
      StandardMerkleTree.verify(t.root, ["bytes32", "bytes32"], values[3], t.proofFor(3)),
    ).toBe(true);
    expect(
      StandardMerkleTree.verify(t.root, ["bytes32", "bytes32"], [c(99), c(100)], t.proofFor(3)),
    ).toBe(false);
  });

  it("verifyProof agrees with the tree (mirrors the on-chain check)", () => {
    const t = buildTree(values);
    expect(verifyProof(t.root, values[0][0], values[0][1], t.proofFor(0))).toBe(true);
    expect(verifyProof(t.root, c(42), values[0][1], t.proofFor(0))).toBe(false);
  });

  it("dump/load round-trips and yields identical proofs", () => {
    const t = buildTree(values);
    const t2 = loadTree(t.dump());
    expect(t2.root).toBe(t.root);
    expect(t2.proofFor(2)).toEqual(t.proofFor(2));
  });
});
