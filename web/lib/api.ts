const API = process.env.NEXT_PUBLIC_API || "http://localhost:8080";

export interface NotarizeResponse {
  id: string;
  contentHash: string;
  metadataHash: string;
  leaf: string;
  tier: string;
  sniffer: { verdict: string; scores: Record<string, number>; modelId: string; teeVerified: boolean };
  storageUri: string | null;
  decryptionKey: string;
  status: string;
  pollUrl: string;
}

export interface Receipt {
  id: string;
  status: "pending_anchor" | "anchored";
  contentHash: string;
  metadataHash: string;
  leaf?: string;
  storageUri?: string | null;
  kind: string;
  tier: string;
  sniffer: { verdict: string; scores: Record<string, number>; modelId: string; teeVerified: boolean };
  batchId?: number;
  merkleIndex?: number;
  merkleRoot?: string;
  proof?: string[];
  txHash?: string;
  anchoredAt?: number;
  createdAt: number;
  // Phase 2 (native tier) provenance
  url?: string | null;
  title?: string | null;
  attested?: boolean;
}

export async function notarize(file: File, meta: Record<string, unknown>): Promise<NotarizeResponse> {
  const fd = new FormData();
  fd.append("file", file);
  fd.append("meta", JSON.stringify(meta));
  const r = await fetch(`${API}/api/notarize`, { method: "POST", body: fd });
  if (!r.ok) throw new Error(await r.text());
  return r.json();
}

export async function getReceipt(id: string): Promise<Receipt> {
  const r = await fetch(`${API}/api/verify/${id}`, { cache: "no-store" });
  if (!r.ok) throw new Error(r.status === 404 ? "Receipt not found" : await r.text());
  return r.json();
}

export async function verifyCheck(id: string, contentHash: string) {
  const r = await fetch(`${API}/api/verify/check`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ id, contentHash }),
  });
  return r.json() as Promise<{ ok: boolean; anchoredAt?: number; txHash?: string; tier?: string; reason?: string }>;
}
