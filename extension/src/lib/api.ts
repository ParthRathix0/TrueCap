import type { CaptureKind } from "@truecap/core";

export interface NotarizeMeta {
  kind: CaptureKind;
  source: "native";
  capturedAt: number;
  url: string;
  title: string;
  extensionPubKey: string;
  deviceAttestation: string;
}

export interface NotarizeResponse {
  id: string;
  contentHash: string;
  tier: string;
  attested: boolean;
  sniffer?: { verdict: string };
  pollUrl: string;
}

/** POST the captured bytes + signed meta to the Phase 1 backend. */
export async function notarize(
  apiBase: string,
  bytes: Uint8Array,
  meta: NotarizeMeta,
): Promise<NotarizeResponse> {
  const fd = new FormData();
  const ab = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  fd.append("file", new Blob([ab], { type: "application/octet-stream" }), "capture.bin");
  fd.append("meta", JSON.stringify(meta));

  const res = await fetch(`${apiBase}/api/notarize`, { method: "POST", body: fd });
  if (!res.ok) throw new Error(`notarize failed: ${res.status} ${await res.text()}`);
  return res.json();
}
