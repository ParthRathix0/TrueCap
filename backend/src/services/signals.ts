import sharp from "sharp";
import type { CaptureKind } from "@truecap/core";

export type Signals = Record<string, number | string>;

const round = (n: number) => Math.round(n * 1000) / 1000;

/** Shannon entropy (bits/byte, 0..8) of a byte buffer. */
function shannonEntropy(bytes: Uint8Array): number {
  if (bytes.length === 0) return 0;
  const hist = new Array<number>(256).fill(0);
  for (const b of bytes) hist[b]++;
  let h = 0;
  for (const cnt of hist) {
    if (!cnt) continue;
    const p = cnt / bytes.length;
    h -= p * Math.log2(p);
  }
  return h;
}

/**
 * Extract explainable, deterministic tamper signals. For images this includes
 * dimensions, luma entropy, an ELA (error-level-analysis) residual, EXIF
 * presence and a perceptual avg-hash. Non-images get size + byte entropy.
 */
export async function extractSignals(data: Uint8Array, kind: CaptureKind): Promise<Signals> {
  if (kind === "image") {
    try {
      return await imageSignals(data);
    } catch {
      // Not a decodable image — fall back to generic byte signals.
      return { size: data.length, byteEntropy: round(shannonEntropy(data)), decodeFailed: 1 };
    }
  }
  return { size: data.length, byteEntropy: round(shannonEntropy(data)) };
}

async function imageSignals(data: Uint8Array): Promise<Signals> {
  const buf = Buffer.from(data);
  const meta = await sharp(buf).metadata();
  const width = meta.width ?? 0;
  const height = meta.height ?? 0;

  const gray = await sharp(buf).removeAlpha().grayscale().raw().toBuffer();
  const entropy = shannonEntropy(new Uint8Array(gray));

  return {
    width,
    height,
    aspect: height ? round(width / height) : 0,
    entropy: round(entropy),
    elaMeanResidual: round(await elaMeanResidual(buf)),
    hasExif: meta.exif ? 1 : 0,
    avgHashHex: await avgHash(buf),
    format: meta.format ?? "unknown",
    size: data.length,
  };
}

/** Mean absolute residual between the image and its JPEG-q90 re-encoding. */
async function elaMeanResidual(buf: Buffer): Promise<number> {
  const original = await sharp(buf).removeAlpha().raw().toBuffer();
  const reencoded = await sharp(buf).jpeg({ quality: 90 }).toBuffer();
  const decoded = await sharp(reencoded).removeAlpha().raw().toBuffer();
  const n = Math.min(original.length, decoded.length);
  if (n === 0) return 0;
  let sum = 0;
  for (let i = 0; i < n; i++) sum += Math.abs(original[i] - decoded[i]);
  return sum / n;
}

/** 64-bit average hash (8x8 grayscale), hex-encoded. */
async function avgHash(buf: Buffer): Promise<string> {
  const g = await sharp(buf).removeAlpha().grayscale().resize(8, 8, { fit: "fill" }).raw().toBuffer();
  let total = 0;
  for (const v of g) total += v;
  const avg = total / g.length;
  let bits = "";
  for (const v of g) bits += v > avg ? "1" : "0";
  let hex = "";
  for (let i = 0; i < 64; i += 4) hex += parseInt(bits.slice(i, i + 4), 2).toString(16);
  return "0x" + hex;
}
