import { sha256 } from "@noble/hashes/sha2";
import { bytesToHex } from "@noble/hashes/utils";

/**
 * SHA-256 as `0x` + 64 hex. Byte-identical to `@truecap/core` and the backend
 * (same @noble/hashes call), so file-match comparisons agree across the stack.
 * Inlined so the web app has no workspace dependency — it deploys to Vercel standalone.
 */
export function sha256Hex(bytes: Uint8Array): `0x${string}` {
  return ("0x" + bytesToHex(sha256(bytes))) as `0x${string}`;
}

/** SHA-256 of a File/Blob, as 0x-hex (matches the server's content hash). */
export async function hashFile(file: File | Blob): Promise<`0x${string}`> {
  const buf = new Uint8Array(await file.arrayBuffer());
  return sha256Hex(buf);
}

/** Quick 8x8 average perceptual hash for images (advisory signal only). */
export async function perceptualHash(file: File | Blob): Promise<string | null> {
  if (!file.type.startsWith("image/")) return null;
  try {
    const img = await loadImage(file);
    const canvas = document.createElement("canvas");
    canvas.width = 8;
    canvas.height = 8;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, 8, 8);
    const { data } = ctx.getImageData(0, 0, 8, 8);
    const grays: number[] = [];
    let total = 0;
    for (let i = 0; i < 64; i++) {
      const g = (data[i * 4] + data[i * 4 + 1] + data[i * 4 + 2]) / 3;
      grays.push(g);
      total += g;
    }
    const avg = total / 64;
    let bits = "";
    for (const g of grays) bits += g > avg ? "1" : "0";
    let hex = "";
    for (let i = 0; i < 64; i += 4) hex += parseInt(bits.slice(i, i + 4), 2).toString(16);
    return "0x" + hex;
  } catch {
    return null;
  }
}

function loadImage(file: File | Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = reject;
    img.src = url;
  });
}

export function kindOf(file: File): "image" | "audio" | "video" | "text" {
  if (file.type.startsWith("image/")) return "image";
  if (file.type.startsWith("audio/")) return "audio";
  if (file.type.startsWith("video/")) return "video";
  return "text";
}
