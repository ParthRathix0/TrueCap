import { describe, it, expect } from "vitest";
import { loadConfig } from "../src/config.js";

describe("loadConfig", () => {
  it("defaults to local-first when OG_ENABLED is false", () => {
    const c = loadConfig({
      OG_ENABLED: "false",
      LOCAL_RPC_URL: "http://127.0.0.1:8545",
      LOCAL_CHAIN_ID: "31337",
      DEPLOYER_PRIVATE_KEY: "0xabc",
    });
    expect(c.ogEnabled).toBe(false);
    expect(c.networkName).toBe("localhost");
    expect(c.rpcUrl).toBe("http://127.0.0.1:8545");
    expect(c.chainId).toBe(31337);
  });

  it("uses ZEROG_* when OG_ENABLED is true", () => {
    const c = loadConfig({
      OG_ENABLED: "true",
      ZEROG_RPC_URL: "https://evmrpc-testnet.0g.ai",
      ZEROG_CHAIN_ID: "16602",
      DEPLOYER_PRIVATE_KEY: "0xabc",
    });
    expect(c.ogEnabled).toBe(true);
    expect(c.networkName).toBe("galileo");
    expect(c.rpcUrl).toContain("0g.ai");
    expect(c.chainId).toBe(16602);
  });

  it("parses booleans, batching and db path", () => {
    const c = loadConfig({
      OG_ENABLED: "false",
      STORE_BLOB: "true",
      COMPUTE_ENABLED: "false",
      BATCH_INTERVAL_MS: "5000",
      BATCH_MAX_SIZE: "16",
      DATABASE_URL: "file:./data/truecap.db",
    });
    expect(c.storeBlob).toBe(true);
    expect(c.computeEnabled).toBe(false);
    expect(c.batchIntervalMs).toBe(5000);
    expect(c.batchMaxSize).toBe(16);
    expect(c.dbPath).toBe("./data/truecap.db");
  });

  it("explicit TRUECAP_CONTRACT_ADDRESS wins over deployment file", () => {
    const c = loadConfig({
      OG_ENABLED: "false",
      TRUECAP_CONTRACT_ADDRESS: "0x1234567890123456789012345678901234567890",
    });
    expect(c.contractAddress).toBe("0x1234567890123456789012345678901234567890");
  });
});
