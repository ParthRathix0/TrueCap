import { describe, it, expect } from "vitest";
import sharp from "sharp";
import { randomBytes } from "node:crypto";
import { extractSignals } from "../src/services/signals.js";

const solidPng = () =>
  sharp({ create: { width: 32, height: 32, channels: 3, background: { r: 128, g: 128, b: 128 } } })
    .png()
    .toBuffer();

const noisyPng = () =>
  sharp(randomBytes(32 * 32 * 3), { raw: { width: 32, height: 32, channels: 3 } }).png().toBuffer();

describe("extractSignals", () => {
  it("extracts image dimensions, entropy and an avg-hash", async () => {
    const s = await extractSignals(new Uint8Array(await solidPng()), "image");
    expect(s.width).toBe(32);
    expect(s.height).toBe(32);
    expect(typeof s.entropy).toBe("number");
    expect(typeof s.avgHashHex).toBe("string");
    expect(s.hasExif).toBe(0);
  });

  it("reports higher luma entropy for noise than for a solid color", async () => {
    const solid = await extractSignals(new Uint8Array(await solidPng()), "image");
    const noisy = await extractSignals(new Uint8Array(await noisyPng()), "image");
    expect(Number(noisy.entropy)).toBeGreaterThan(Number(solid.entropy));
  });

  it("handles non-image content with size + byteEntropy", async () => {
    const s = await extractSignals(new TextEncoder().encode("hello"), "text");
    expect(s.size).toBe(5);
    expect(typeof s.byteEntropy).toBe("number");
  });
});
