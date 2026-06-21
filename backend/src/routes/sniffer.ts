import { Router } from "express";
import multer from "multer";
import type { CaptureKind } from "@truecap/core";
import type { RouteDeps } from "./notarize.js";

const KINDS: CaptureKind[] = ["image", "audio", "text", "video"];

export function makeSnifferRouter(deps: RouteDeps): Router {
  const router = Router();
  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 25 * 1024 * 1024 } });

  router.post("/", upload.single("file"), async (req, res) => {
    try {
      if (!req.file) return res.status(400).json({ error: "file required (multipart field 'file')" });
      const kindRaw = String(req.body.kind ?? "image");
      const kind = (KINDS.includes(kindRaw as CaptureKind) ? kindRaw : "image") as CaptureKind;
      const result = await deps.adapters.sniffer.analyze(new Uint8Array(req.file.buffer), kind);
      return res.json(result);
    } catch (e) {
      return res.status(400).json({ error: (e as Error).message });
    }
  });

  return router;
}
