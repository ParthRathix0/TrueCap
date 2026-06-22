import { Router } from "express";
import multer from "multer";
import { z } from "zod";
import { notarizeCapture } from "../services/notarize.js";
import type { Adapters } from "../adapters/factory.js";
import type { Config } from "../config.js";
import type { DB } from "../db/schema.js";

const MetaSchema = z.object({
  kind: z.enum(["image", "audio", "text", "video"]),
  source: z.enum(["native", "imported"]).default("imported"),
  capturedAt: z.number().optional(),
  perceptualHash: z.string().nullable().optional(),
  // ---- Phase 2 (native tier): extension-signed attestation ----
  url: z.string().optional(),
  title: z.string().optional(),
  extensionPubKey: z.string().optional(),
  deviceAttestation: z.string().optional(),
});

export interface RouteDeps {
  adapters: Adapters;
  cfg: Config;
  db: DB;
}

export function makeNotarizeRouter(deps: RouteDeps): Router {
  const router = Router();
  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 25 * 1024 * 1024 } });

  router.post("/", upload.single("file"), async (req, res) => {
    try {
      if (!req.file) return res.status(400).json({ error: "file required (multipart field 'file')" });
      const meta = MetaSchema.parse(JSON.parse(req.body.meta ?? "{}"));
      const result = await notarizeCapture({
        data: new Uint8Array(req.file.buffer),
        meta: {
          kind: meta.kind,
          source: meta.source,
          capturedAt: meta.capturedAt,
          perceptualHash: meta.perceptualHash ?? null,
          url: meta.url,
          title: meta.title,
          extensionPubKey: meta.extensionPubKey,
          deviceAttestation: meta.deviceAttestation,
        },
        adapters: deps.adapters,
        cfg: deps.cfg,
        db: deps.db,
      });
      return res.json(result);
    } catch (e) {
      return res.status(400).json({ error: (e as Error).message });
    }
  });

  return router;
}
