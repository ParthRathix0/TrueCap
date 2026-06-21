import { describe, it, expect } from "vitest";
import sharp from "sharp";
import { LocalHeuristicSniffer, OgComputeSniffer, tierFrom } from "../src/adapters/sniffer.js";
import { loadConfig } from "../src/config.js";
import type { SnifferResult } from "@truecap/core";

const solidPng = () =>
  sharp({ create: { width: 32, height: 32, channels: 3, background: { r: 128, g: 128, b: 128 } } })
    .png()
    .toBuffer();

const inRange = (n: number) => n >= 0 && n <= 1;

describe("LocalHeuristicSniffer", () => {
  it("returns a structured verdict with normalized scores for a clean image", async () => {
    const s = new LocalHeuristicSniffer();
    const r = await s.analyze(new Uint8Array(await solidPng()), "image");
    expect(["clean", "suspicious", "fake"]).toContain(r.verdict);
    expect(r.verdict).toBe("clean"); // solid color => ~0 ELA/entropy
    expect(inRange(r.scores.diffusion)).toBe(true);
    expect(inRange(r.scores.screenRecapture)).toBe(true);
    expect(inRange(r.scores.textEdit)).toBe(true);
    expect(inRange(r.scores.voiceClone)).toBe(true);
    expect(r.provider).toBe("local");
    expect(r.teeVerified).toBe(false);
    expect(r.signals.width).toBe(32);
  });
});

describe("tierFrom", () => {
  const base: SnifferResult = {
    verdict: "clean",
    scores: { diffusion: 0, voiceClone: 0, screenRecapture: 0, textEdit: 0 },
    signals: {},
    modelId: "x",
    provider: "local",
    teeVerified: false,
  };
  it("echoes the source for clean captures", () => {
    expect(tierFrom(base, "imported")).toBe("imported");
    expect(tierFrom(base, "native")).toBe("native");
  });
  it("downgrades to recapture on high screenRecapture or a fake verdict", () => {
    expect(tierFrom({ ...base, scores: { ...base.scores, screenRecapture: 0.7 } }, "native")).toBe("recapture");
    expect(tierFrom({ ...base, verdict: "fake" }, "imported")).toBe("recapture");
  });
});

describe("OgComputeSniffer", () => {
  it("falls back to local (never throws) when the endpoint is unreachable", async () => {
    const cfg = loadConfig({
      OG_ENABLED: "true",
      COMPUTE_ENABLED: "true",
      ZEROG_COMPUTE_BASE_URL: "http://127.0.0.1:1/v1",
      ZEROG_COMPUTE_API_KEY: "sk-test",
      ZEROG_COMPUTE_MODEL: "qwen2.5-omni",
    });
    const sniffer = new OgComputeSniffer(cfg, new LocalHeuristicSniffer());
    const r = await sniffer.analyze(new Uint8Array(await solidPng()), "image");
    expect(["clean", "suspicious", "fake"]).toContain(r.verdict);
    expect(r.teeVerified).toBe(false);
    expect(r.signals.computeError).toBeDefined;
  }, 15000);
});
