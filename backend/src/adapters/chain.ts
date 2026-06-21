import { ethers } from "ethers";
import { verifyProof } from "@truecap/core/merkle";
import type { Hex } from "@truecap/core";
import type { Config } from "../config.js";

export interface AnchorResult {
  batchId: number;
  txHash: string;
  blockNumber: number;
  blockTs: number;
}

export interface BatchInfo {
  merkleRoot: string;
  timestamp: number;
  leafCount: number;
  submitter: string;
  storageUri: string;
}

export interface ChainAdapter {
  anchorBatch(root: string, leafCount: number, storageUri: string): Promise<AnchorResult>;
  verifyInclusion(
    batchId: number,
    contentHash: string,
    metadataHash: string,
    proof: string[],
  ): Promise<{ ok: boolean; ts: number }>;
  getBatch(batchId: number): Promise<BatchInfo | null>;
}

export const TRUECAP_ABI = [
  "function anchorBatch(bytes32 merkleRoot, uint32 leafCount, string storageUri) external returns (uint256)",
  "function batches(uint256) view returns (bytes32 merkleRoot, uint64 timestamp, uint32 leafCount, address submitter, string storageUri)",
  "function verifyInclusion(uint256 batchId, bytes32 contentHash, bytes32 metadataHash, bytes32[] proof) view returns (bool ok, uint64 ts)",
  "event BatchAnchored(uint256 indexed batchId, bytes32 indexed merkleRoot, uint64 timestamp, uint32 leafCount, address indexed submitter, string storageUri)",
] as const;

/** Talks to a deployed TrueCapAnchor via ethers (local Hardhat or 0G testnet). */
export class EthersChainAdapter implements ChainAdapter {
  private readonly provider: ethers.JsonRpcProvider;
  private readonly contract: ethers.Contract;

  constructor(cfg: Config) {
    if (!cfg.contractAddress) {
      throw new Error(
        "No contract address. Deploy first (deploy:local / deploy:galileo) or set TRUECAP_CONTRACT_ADDRESS.",
      );
    }
    this.provider = new ethers.JsonRpcProvider(cfg.rpcUrl);
    const wallet = new ethers.Wallet(cfg.deployerKey, this.provider);
    this.contract = new ethers.Contract(cfg.contractAddress, TRUECAP_ABI, wallet);
  }

  async anchorBatch(root: string, leafCount: number, storageUri: string): Promise<AnchorResult> {
    const tx = await this.contract.anchorBatch(root, leafCount, storageUri);
    const receipt = await tx.wait();
    const ev = receipt.logs
      .map((l: ethers.Log) => {
        try {
          return this.contract.interface.parseLog(l);
        } catch {
          return null;
        }
      })
      .find((p: ethers.LogDescription | null) => p?.name === "BatchAnchored");
    if (!ev) throw new Error("BatchAnchored event missing from receipt");
    const block = await this.provider.getBlock(receipt.blockNumber);
    return {
      batchId: Number(ev.args.batchId),
      txHash: receipt.hash,
      blockNumber: receipt.blockNumber,
      blockTs: Number(block?.timestamp ?? 0),
    };
  }

  async verifyInclusion(
    batchId: number,
    contentHash: string,
    metadataHash: string,
    proof: string[],
  ): Promise<{ ok: boolean; ts: number }> {
    const [ok, ts] = await this.contract.verifyInclusion(batchId, contentHash, metadataHash, proof);
    return { ok: Boolean(ok), ts: Number(ts) };
  }

  async getBatch(batchId: number): Promise<BatchInfo | null> {
    const b = await this.contract.batches(batchId);
    if (b.merkleRoot === ethers.ZeroHash) return null;
    return {
      merkleRoot: b.merkleRoot,
      timestamp: Number(b.timestamp),
      leafCount: Number(b.leafCount),
      submitter: b.submitter,
      storageUri: b.storageUri,
    };
  }
}

/**
 * In-memory chain for hermetic tests. `verifyInclusion` reuses the same
 * `@truecap/core` proof verification as the wire format, so it cannot drift
 * from the Solidity contract.
 */
export class MockChainAdapter implements ChainAdapter {
  private readonly batches: BatchInfo[] = [];

  async anchorBatch(root: string, leafCount: number, storageUri: string): Promise<AnchorResult> {
    const batchId = this.batches.length;
    const blockTs = Math.floor(Date.now() / 1000);
    this.batches.push({
      merkleRoot: root,
      timestamp: blockTs,
      leafCount,
      submitter: "0xmock",
      storageUri,
    });
    return { batchId, txHash: `0xmock${batchId.toString(16).padStart(8, "0")}`, blockNumber: batchId + 1, blockTs };
  }

  async verifyInclusion(
    batchId: number,
    contentHash: string,
    metadataHash: string,
    proof: string[],
  ): Promise<{ ok: boolean; ts: number }> {
    const b = this.batches[batchId];
    if (!b) return { ok: false, ts: 0 };
    const ok = verifyProof(b.merkleRoot as Hex, contentHash as Hex, metadataHash as Hex, proof as Hex[]);
    return { ok, ts: b.timestamp };
  }

  async getBatch(batchId: number): Promise<BatchInfo | null> {
    return this.batches[batchId] ?? null;
  }
}
