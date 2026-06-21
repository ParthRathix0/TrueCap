import { ethers } from "ethers";
import type { Receipt } from "./api";

const ABI = [
  "function verifyInclusion(uint256 batchId, bytes32 contentHash, bytes32 metadataHash, bytes32[] proof) view returns (bool ok, uint64 ts)",
];

export interface OnChainArgs {
  batchId: number;
  contentHash: string;
  metadataHash: string;
  proof: string[];
}

export function chainConfig() {
  return {
    rpcUrl: process.env.NEXT_PUBLIC_RPC_URL || "http://127.0.0.1:8545",
    contractAddress: process.env.NEXT_PUBLIC_CONTRACT_ADDRESS || "",
  };
}

/** Pure mapping from a receipt to verify args (null if not yet anchored). */
export function receiptToOnChainArgs(r: Pick<Receipt, "batchId" | "contentHash" | "metadataHash" | "proof">): OnChainArgs | null {
  if (r.batchId === undefined || !r.proof || r.proof.length === undefined) return null;
  return { batchId: r.batchId, contentHash: r.contentHash, metadataHash: r.metadataHash, proof: r.proof };
}

/**
 * Trustless inclusion check: read the contract directly via a public RPC and
 * confirm the proof — no trust in the TrueCap backend.
 */
export async function verifyOnChain(args: OnChainArgs): Promise<{ ok: boolean; ts: number; rpcUrl: string; contractAddress: string }> {
  const { rpcUrl, contractAddress } = chainConfig();
  if (!contractAddress) throw new Error("NEXT_PUBLIC_CONTRACT_ADDRESS is not set");
  const provider = new ethers.JsonRpcProvider(rpcUrl);
  const contract = new ethers.Contract(contractAddress, ABI, provider);
  const [ok, ts] = await contract.verifyInclusion(args.batchId, args.contentHash, args.metadataHash, args.proof);
  return { ok: Boolean(ok), ts: Number(ts), rpcUrl, contractAddress };
}
