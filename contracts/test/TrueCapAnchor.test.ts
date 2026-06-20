import { expect } from "chai";
import { ethers } from "hardhat";

// Local alias to avoid cross-package type resolution under node10 moduleResolution;
// @truecap/core (ESM, subpath export) is loaded at runtime via dynamic import below.
type Hex = `0x${string}`;

const c = (n: number) => ("0x" + n.toString(16).padStart(64, "0")) as Hex;

async function deploy() {
  const C = await ethers.getContractFactory("TrueCapAnchor");
  const inst = await C.deploy();
  await inst.waitForDeployment();
  return inst;
}

describe("TrueCapAnchor", () => {
  it("anchors a batch and emits BatchAnchored", async () => {
    const a = await deploy();
    await expect(a.anchorBatch(c(99), 3, "local://manifest")).to.emit(a, "BatchAnchored");
    const b = await a.batches(0);
    expect(b.leafCount).to.equal(3n);
    expect(b.storageUri).to.equal("local://manifest");
    expect(await a.nextBatchId()).to.equal(1n);
  });

  it("reverts on zero root, zero count, and non-aggregator caller", async () => {
    const a = await deploy();
    await expect(a.anchorBatch(ethers.ZeroHash, 1, "x")).to.be.revertedWithCustomError(a, "InvalidRoot");
    await expect(a.anchorBatch(c(1), 0, "x")).to.be.revertedWithCustomError(a, "InvalidLeafCount");
    const [, outsider] = await ethers.getSigners();
    await expect(a.connect(outsider).anchorBatch(c(1), 1, "x")).to.be.revertedWithCustomError(a, "NotAuthorized");
  });

  it("verifies a real proof built by @truecap/core (cross-language)", async () => {
    // @ts-ignore - ESM subpath export, resolved by Node at runtime
    const { buildTree } = await import("@truecap/core/merkle");
    const a = await deploy();
    const values: Array<[Hex, Hex]> = [
      [c(1), c(2)],
      [c(3), c(4)],
      [c(5), c(6)],
      [c(7), c(8)],
    ];
    const tree = buildTree(values);
    await (await a.anchorBatch(tree.root, values.length, "local://m")).wait();

    const [ok, ts] = await a.verifyInclusion(0, values[2][0], values[2][1], tree.proofFor(2));
    expect(ok).to.equal(true);
    expect(ts).to.be.greaterThan(0n);

    const [bad] = await a.verifyInclusion(0, c(123), c(456), tree.proofFor(2));
    expect(bad).to.equal(false);
  });

  it("returns (false, 0) for an unknown batch", async () => {
    const a = await deploy();
    const [ok, ts] = await a.verifyInclusion(999, c(1), c(2), []);
    expect(ok).to.equal(false);
    expect(ts).to.equal(0n);
  });

  it("owner manages aggregators and transfers ownership; guards zero address", async () => {
    const a = await deploy();
    const [owner, other] = await ethers.getSigners();
    await expect(a.setAggregator(ethers.ZeroAddress, true)).to.be.revertedWithCustomError(a, "ZeroAddress");

    await a.setAggregator(other.address, true);
    expect(await a.aggregators(other.address)).to.equal(true);
    // newly-authorized aggregator can anchor
    await expect(a.connect(other).anchorBatch(c(7), 1, "x")).to.emit(a, "BatchAnchored");

    await expect(a.connect(other).setAggregator(owner.address, false)).to.be.revertedWithCustomError(a, "NotAuthorized");

    await a.transferOwnership(other.address);
    expect(await a.owner()).to.equal(other.address);
  });
});
