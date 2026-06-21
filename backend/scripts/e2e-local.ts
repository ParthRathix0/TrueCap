/**
 * Live end-to-end check against a running backend + local chain.
 *
 * Prereqs (separate terminals):
 *   pnpm --filter truecap-contracts node
 *   pnpm --filter truecap-contracts deploy:local
 *   BATCH_INTERVAL_MS=3000 pnpm --filter truecap-backend dev
 * Then:
 *   pnpm --filter truecap-backend tsx scripts/e2e-local.ts
 */
import sharp from "sharp";

const API = process.env.API || "http://localhost:8080";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const png = await sharp({ create: { width: 24, height: 24, channels: 3, background: { r: 50, g: 120, b: 200 } } })
    .png()
    .toBuffer();

  const fd = new FormData();
  fd.append("file", new Blob([png], { type: "image/png" }), "demo.png");
  fd.append("meta", JSON.stringify({ kind: "image", source: "imported", capturedAt: Date.now() }));

  const nres = await fetch(`${API}/api/notarize`, { method: "POST", body: fd });
  if (!nres.ok) throw new Error(`notarize failed: ${nres.status} ${await nres.text()}`);
  const notarized = (await nres.json()) as { id: string; contentHash: string; tier: string; sniffer?: { verdict?: string } };
  console.log("notarized:", {
    id: notarized.id,
    contentHash: notarized.contentHash,
    tier: notarized.tier,
    verdict: notarized.sniffer?.verdict,
  });

  const deadline = Date.now() + 60_000;
  let receipt: any;
  while (Date.now() < deadline) {
    receipt = await (await fetch(`${API}/api/verify/${notarized.id}`)).json();
    if (receipt.status === "anchored") break;
    await sleep(1500);
  }
  if (receipt?.status !== "anchored") throw new Error("timed out waiting for anchor");
  console.log("anchored:", { batchId: receipt.batchId, tx: receipt.txHash, root: receipt.merkleRoot });

  const check = await (
    await fetch(`${API}/api/verify/check`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ id: notarized.id, contentHash: notarized.contentHash }),
    })
  ).json();
  if (!check.ok) throw new Error(`inclusion check failed: ${JSON.stringify(check)}`);
  console.log(`VERIFIED ok=${check.ok} anchoredAt=${check.anchoredAt} tx=${check.txHash}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
