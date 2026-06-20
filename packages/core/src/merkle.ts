import { StandardMerkleTree } from "@openzeppelin/merkle-tree";
import type { Hex } from "./types.js";

/**
 * Leaf encoding for the TrueCap Merkle tree. Each leaf value is the pair
 * `[contentHash, metadataHash]` (both bytes32). This MUST stay in lockstep with
 * `TrueCapAnchor.verifyInclusion`, which derives the same OpenZeppelin standard
 * leaf: `keccak256(bytes.concat(keccak256(abi.encode(contentHash, metadataHash))))`.
 */
const ENCODING: string[] = ["bytes32", "bytes32"];

/** The OpenZeppelin standard leaf hash for a single `[contentHash, metadataHash]` value. */
export function computeLeaf(contentHash: Hex, metadataHash: Hex): Hex {
  const tree = StandardMerkleTree.of([[contentHash, metadataHash]], ENCODING);
  for (const [, value] of tree.entries()) {
    return tree.leafHash(value) as Hex;
  }
  /* c8 ignore next */
  throw new Error("unreachable: single-leaf tree has no entries");
}

export interface TrueCapTree {
  root: Hex;
  proofFor(index: number): Hex[];
  dump(): unknown;
}

/** Build a sorted-pair Merkle tree over `[contentHash, metadataHash]` values. */
export function buildTree(values: Array<[Hex, Hex]>): TrueCapTree {
  const tree = StandardMerkleTree.of(values as string[][], ENCODING);
  return {
    root: tree.root as Hex,
    proofFor: (index: number) => tree.getProof(index) as Hex[],
    dump: () => tree.dump(),
  };
}

/** Rehydrate a tree previously serialized with `dump()` (e.g. from the DB). */
export function loadTree(dump: unknown): TrueCapTree {
  const tree = StandardMerkleTree.load(dump as ReturnType<StandardMerkleTree<string[]>["dump"]>);
  return {
    root: tree.root as Hex,
    proofFor: (index: number) => tree.getProof(index) as Hex[],
    dump: () => tree.dump(),
  };
}

/**
 * Verify a `[contentHash, metadataHash]` membership proof against a root using the
 * exact same semantics as the on-chain `verifyInclusion`. Used by the in-memory
 * MockChainAdapter so it can't drift from the contract.
 */
export function verifyProof(root: Hex, contentHash: Hex, metadataHash: Hex, proof: Hex[]): boolean {
  return StandardMerkleTree.verify(root, ENCODING, [contentHash, metadataHash], proof);
}
