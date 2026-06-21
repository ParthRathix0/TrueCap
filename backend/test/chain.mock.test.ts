import { describe, it, expect } from "vitest";
import { MockChainAdapter } from "../src/adapters/chain.js";
import { buildTree } from "@truecap/core/merkle";
import type { Hex } from "@truecap/core";

const c = (n: number) => ("0x" + n.toString(16).padStart(64, "0")) as Hex;

describe("MockChainAdapter", () => {
  it("anchors and verifies inclusion, mirroring the contract", async () => {
    const chain = new MockChainAdapter();
    const values: Array<[Hex, Hex]> = [
      [c(1), c(2)],
      [c(3), c(4)],
      [c(5), c(6)],
    ];
    const tree = buildTree(values);
    const res = await chain.anchorBatch(tree.root, values.length, "local://m");
    expect(res.batchId).toBe(0);
    expect(res.txHash).toMatch(/^0x/);

    const ok = await chain.verifyInclusion(0, values[1][0], values[1][1], tree.proofFor(1));
    expect(ok.ok).toBe(true);
    expect(ok.ts).toBeGreaterThan(0);

    const bad = await chain.verifyInclusion(0, c(77), c(88), tree.proofFor(1));
    expect(bad.ok).toBe(false);
  });

  it("returns ok=false for an unknown batch", async () => {
    const chain = new MockChainAdapter();
    const r = await chain.verifyInclusion(5, c(1), c(2), []);
    expect(r.ok).toBe(false);
    expect(r.ts).toBe(0);
  });

  it("getBatch returns stored batch info", async () => {
    const chain = new MockChainAdapter();
    const tree = buildTree([[c(1), c(2)]]);
    await chain.anchorBatch(tree.root, 1, "local://only");
    const b = await chain.getBatch(0);
    expect(b?.merkleRoot).toBe(tree.root);
    expect(b?.leafCount).toBe(1);
    expect(b?.storageUri).toBe("local://only");
  });
});
