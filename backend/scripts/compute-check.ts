/**
 * Probe the configured tamper sniffer (0G Compute Router when COMPUTE_ENABLED,
 * else local heuristic) on a generated image and print the verdict + provider.
 *   pnpm --filter truecap-backend exec tsx scripts/compute-check.ts
 */
import dotenv from "dotenv";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { loadConfig } from "../src/config.js";
import { LocalHeuristicSniffer, OgComputeSniffer } from "../src/adapters/sniffer.js";

dotenv.config({ path: resolve(dirname(fileURLToPath(import.meta.url)), "../../.env") });
const cfg = loadConfig();
console.log("computeEnabled:", cfg.computeEnabled, "| model:", cfg.zerog.computeModel);
console.log("base:", cfg.zerog.computeBaseUrl);

const sniffer = cfg.computeEnabled
  ? new OgComputeSniffer(cfg, new LocalHeuristicSniffer())
  : new LocalHeuristicSniffer();

const png = await sharp({ create: { width: 24, height: 24, channels: 3, background: { r: 80, g: 120, b: 160 } } })
  .png()
  .toBuffer();

const r = await sniffer.analyze(new Uint8Array(png), "image");
console.log("provider    :", r.provider);
console.log("verdict     :", r.verdict, "| teeVerified:", r.teeVerified);
console.log("scores      :", JSON.stringify(r.scores));
if (r.signals.computeError) console.log("computeError:", r.signals.computeError);
if (r.signals.reason) console.log("reason      :", r.signals.reason);
