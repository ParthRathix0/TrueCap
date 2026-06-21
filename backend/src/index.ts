import express, { type Express } from "express";
import cors from "cors";
import dotenv from "dotenv";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { loadConfig } from "./config.js";
import { initDb } from "./db/schema.js";
import { buildAdapters } from "./adapters/factory.js";
import { makeNotarizeRouter, type RouteDeps } from "./routes/notarize.js";
import { makeVerifyRouter } from "./routes/verify.js";
import { makeSnifferRouter } from "./routes/sniffer.js";
import { startBatchWorker } from "./workers/batchAnchor.js";

/** Build the Express app from injected deps (no listen, no worker) — used by tests too. */
export function createApp(deps: RouteDeps): Express {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: "1mb" }));
  app.get("/health", (_req, res) => res.json({ ok: true, network: deps.cfg.networkName, ts: Date.now() }));
  app.use("/api/notarize", makeNotarizeRouter(deps));
  app.use("/api/verify", makeVerifyRouter(deps));
  app.use("/api/sniffer", makeSnifferRouter(deps));
  return app;
}

async function main() {
  dotenv.config({ path: resolve(dirname(fileURLToPath(import.meta.url)), "../../.env") });
  const cfg = loadConfig();
  const db = initDb(cfg.dbPath);
  const adapters = buildAdapters(cfg);
  const app = createApp({ adapters, cfg, db });

  startBatchWorker({ db, adapters, cfg });
  app.listen(cfg.port, () => {
    console.log(`🟢 TrueCap API on :${cfg.port} (network=${cfg.networkName}, og=${cfg.ogEnabled})`);
  });
}

// Run only when executed directly (not when imported by tests).
if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
