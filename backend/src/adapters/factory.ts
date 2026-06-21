import { dirname, join } from "node:path";
import type { Config } from "../config.js";
import { type StorageAdapter, LocalFsStorage, makeOgStorage } from "./storage.js";
import { type SnifferProvider, LocalHeuristicSniffer, OgComputeSniffer } from "./sniffer.js";
import { type ChainAdapter, EthersChainAdapter, MockChainAdapter } from "./chain.js";

export interface Adapters {
  storage: StorageAdapter;
  sniffer: SnifferProvider;
  chain: ChainAdapter;
}

export interface BuildOptions {
  /** Use the in-memory chain (hermetic tests) instead of a real RPC. */
  useMockChain?: boolean;
}

/** Construct the storage/sniffer/chain trio from config. */
export function buildAdapters(cfg: Config, opts: BuildOptions = {}): Adapters {
  const storage: StorageAdapter = cfg.ogEnabled
    ? makeOgStorage(cfg)
    : new LocalFsStorage(join(dirname(cfg.dbPath), "storage"));

  const base = new LocalHeuristicSniffer();
  const sniffer: SnifferProvider = cfg.computeEnabled ? new OgComputeSniffer(cfg, base) : base;

  const chain: ChainAdapter = opts.useMockChain ? new MockChainAdapter() : new EthersChainAdapter(cfg);

  return { storage, sniffer, chain };
}
