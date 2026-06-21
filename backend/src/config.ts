import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

export type NetworkName = "localhost" | "galileo";

export interface Config {
  ogEnabled: boolean;
  storeBlob: boolean;
  computeEnabled: boolean;
  networkName: NetworkName;
  rpcUrl: string;
  chainId: number;
  deployerKey: string;
  contractAddress: string | null;
  zerog: {
    storageIndexer: string;
    storageRpc: string;
    computeBaseUrl: string;
    computeApiKey: string;
    computeModel: string;
    computePrivateKey: string;
  };
  tee: { provider: string; signer: string };
  batchIntervalMs: number;
  batchMaxSize: number;
  port: number;
  dbPath: string;
}

type Env = Record<string, string | undefined>;

const bool = (v: string | undefined, dflt = false): boolean =>
  v === undefined ? dflt : v.toLowerCase() === "true";
const num = (v: string | undefined, dflt: number): number => {
  const n = Number(v);
  return Number.isFinite(n) && v !== undefined && v !== "" ? n : dflt;
};

const MODULE_DIR = dirname(fileURLToPath(import.meta.url));

/** Read the deploy script's output for a network, or null if absent. */
function readDeployment(network: NetworkName): string | null {
  try {
    // backend/src (or backend/dist) -> ../../contracts/deployments/<network>.json
    const p = resolve(MODULE_DIR, "../../contracts/deployments", `${network}.json`);
    const json = JSON.parse(readFileSync(p, "utf8")) as { address?: string };
    return json.address ?? null;
  } catch {
    return null;
  }
}

export function loadConfig(env: Env = process.env): Config {
  const ogEnabled = bool(env.OG_ENABLED, false);
  const networkName: NetworkName = ogEnabled ? "galileo" : "localhost";

  const rpcUrl = ogEnabled
    ? env.ZEROG_RPC_URL || "https://evmrpc-testnet.0g.ai"
    : env.LOCAL_RPC_URL || "http://127.0.0.1:8545";
  const chainId = ogEnabled ? num(env.ZEROG_CHAIN_ID, 16602) : num(env.LOCAL_CHAIN_ID, 31337);

  const contractAddress =
    (env.TRUECAP_CONTRACT_ADDRESS && env.TRUECAP_CONTRACT_ADDRESS.trim()) ||
    readDeployment(networkName);

  return {
    ogEnabled,
    storeBlob: bool(env.STORE_BLOB, true),
    computeEnabled: bool(env.COMPUTE_ENABLED, false),
    networkName,
    rpcUrl,
    chainId,
    deployerKey: env.DEPLOYER_PRIVATE_KEY || "",
    contractAddress: contractAddress || null,
    zerog: {
      storageIndexer: env.ZEROG_STORAGE_INDEXER_URL || "https://indexer-storage-testnet-turbo.0g.ai",
      storageRpc: env.ZEROG_STORAGE_RPC_URL || rpcUrl,
      computeBaseUrl: env.ZEROG_COMPUTE_BASE_URL || "",
      computeApiKey: env.ZEROG_COMPUTE_API_KEY || "",
      computeModel: env.ZEROG_COMPUTE_MODEL || "qwen2.5-omni",
      computePrivateKey: env.COMPUTE_PRIVATE_KEY || "",
    },
    tee: { provider: env.TEE_PROVIDER_ADDRESS || "", signer: env.TEE_SIGNER_ADDRESS || "" },
    batchIntervalMs: num(env.BATCH_INTERVAL_MS, 30000),
    batchMaxSize: num(env.BATCH_MAX_SIZE, 512),
    port: num(env.PORT, 8080),
    dbPath: (env.DATABASE_URL || "file:./data/truecap.db").replace(/^file:/, ""),
  };
}
