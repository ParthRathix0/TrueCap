import { describe, it, expect } from "vitest";
import { buildAdapters } from "../src/adapters/factory.js";
import { LocalFsStorage } from "../src/adapters/storage.js";
import { LocalHeuristicSniffer, OgComputeSniffer } from "../src/adapters/sniffer.js";
import { MockChainAdapter } from "../src/adapters/chain.js";
import { loadConfig } from "../src/config.js";

describe("buildAdapters", () => {
  it("selects local adapters in local-first mode", () => {
    const cfg = loadConfig({ OG_ENABLED: "false", COMPUTE_ENABLED: "false" });
    const a = buildAdapters(cfg, { useMockChain: true });
    expect(a.storage).toBeInstanceOf(LocalFsStorage);
    expect(a.sniffer).toBeInstanceOf(LocalHeuristicSniffer);
    expect(a.chain).toBeInstanceOf(MockChainAdapter);
  });

  it("selects the 0G Compute sniffer when COMPUTE_ENABLED is true", () => {
    const cfg = loadConfig({
      OG_ENABLED: "false",
      COMPUTE_ENABLED: "true",
      ZEROG_COMPUTE_BASE_URL: "http://127.0.0.1:1/v1",
      ZEROG_COMPUTE_API_KEY: "sk",
    });
    const a = buildAdapters(cfg, { useMockChain: true });
    expect(a.sniffer).toBeInstanceOf(OgComputeSniffer);
  });
});
