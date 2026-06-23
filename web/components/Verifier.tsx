"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2, Link2, ExternalLink, UploadCloud } from "lucide-react";
import { getReceipt, type Receipt } from "@/lib/api";
import { verifyOnChain, receiptToOnChainArgs, chainConfig } from "@/lib/chain";
import { hashFile } from "@/lib/hash";
import { TierSeal, VerifyStamp, VerdictTag } from "@/components/Badge";

type OnChain =
  | { state: "idle" }
  | { state: "checking" }
  | { state: "ok"; ts: number; rpcUrl: string; contractAddress: string }
  | { state: "fail" }
  | { state: "error"; msg: string };

export function Verifier({ id }: { id: string }) {
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [error, setError] = useState<string>("");
  const [onchain, setOnchain] = useState<OnChain>({ state: "idle" });

  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    async function tick() {
      try {
        const r = await getReceipt(id);
        if (!alive) return;
        setReceipt(r);
        if (r.status !== "anchored") timer = setTimeout(tick, 4000);
      } catch (e) {
        if (alive) setError((e as Error).message);
      }
    }
    tick();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [id]);

  async function runOnChain() {
    if (!receipt) return;
    const args = receiptToOnChainArgs(receipt);
    if (!args) return;
    setOnchain({ state: "checking" });
    try {
      const res = await verifyOnChain(args);
      setOnchain(res.ok ? { state: "ok", ts: res.ts, rpcUrl: res.rpcUrl, contractAddress: res.contractAddress } : { state: "fail" });
    } catch (e) {
      setOnchain({ state: "error", msg: (e as Error).message });
    }
  }

  if (error) {
    return (
      <div className="receipt p-6">
        <div className="font-display text-lg font-bold">Receipt not found</div>
        <p className="mt-2 font-mono text-sm text-ink-soft">{error}</p>
        <p className="mt-1 font-body text-sm text-ink-soft">Check the id, or the capture may still be propagating.</p>
      </div>
    );
  }

  if (!receipt) {
    return (
      <div className="flex items-center gap-2 font-mono text-sm text-ink-soft">
        <Loader2 className="h-4 w-4 animate-spin" /> loading receipt…
      </div>
    );
  }

  const anchored = receipt.status === "anchored";

  return (
    <div className="space-y-6">
    <div className="receipt animate-feed p-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <div className="font-display text-lg font-bold">TrueCap receipt</div>
          <div className="eyebrow break-all">{receipt.id}</div>
        </div>
        <VerdictTag verdict={receipt.sniffer.verdict} teeVerified={receipt.sniffer.teeVerified} />
      </div>

      <hr className="dash-rule my-4" />

      <dl className="space-y-2">
        <Line k="content sha-256" v={receipt.contentHash} />
        <Line k="metadata sha-256" v={receipt.metadataHash} />
        {receipt.leaf && <Line k="leaf" v={receipt.leaf} />}
        {anchored && receipt.merkleRoot && <Line k="merkle root" v={receipt.merkleRoot} />}
        {anchored && <Line k="batch" v={`#${receipt.batchId}  ·  leaf index ${receipt.merkleIndex}`} />}
        {anchored && receipt.txHash && <Line k="anchor tx" v={receipt.txHash} />}
        {anchored && receipt.anchoredAt && <Line k="anchored at" v={`block ts ${receipt.anchoredAt}`} />}
        <Line k="kind" v={receipt.kind} />
      </dl>

      {receipt.url && (
        <>
          <hr className="dash-rule my-4" />
          <div>
            <div className="eyebrow mb-2">captured from · native</div>
            <dl className="space-y-2">
              <Line k="page url" v={receipt.url} />
              {receipt.title ? <Line k="page title" v={receipt.title} /> : null}
            </dl>
          </div>
        </>
      )}

      <hr className="dash-rule my-4" />

      <Scores scores={receipt.sniffer.scores} />

      <hr className="dash-rule my-4" />

      <div className="flex flex-wrap items-center justify-between gap-4">
        <TierSeal tier={receipt.tier} />
        <div className="text-right">
          {!anchored && <VerifyStamp state="pending" />}
          {anchored && onchain.state === "idle" && (
            <button className="btn btn-primary" onClick={runOnChain} type="button">
              <Link2 className="h-4 w-4" /> Verify on-chain
            </button>
          )}
          {onchain.state === "checking" && (
            <span className="inline-flex items-center gap-2 font-mono text-xs uppercase tracking-[0.2em] text-ink-soft">
              <Loader2 className="h-4 w-4 animate-spin" /> reading chain…
            </span>
          )}
          {onchain.state === "ok" && <VerifyStamp state="verified" />}
          {onchain.state === "fail" && <VerifyStamp state="flagged" label="Proof failed" />}
          {onchain.state === "error" && (
            <span className="block max-w-[16rem] font-mono text-xs text-flag">{onchain.msg}</span>
          )}
        </div>
      </div>

      {(receipt.attested || receipt.tier === "native") && (
        <p className="mt-4 font-body text-xs text-ink-soft">
          <span className="font-mono uppercase tracking-[0.1em] text-seal">extension-attested</span> — signed by a
          TrueCap extension instance at capture time, binding the page URL + time to these exact bytes. Strong
          provenance, not a hardware root of trust.
        </p>
      )}

      {onchain.state === "ok" && (
        <p className="mt-4 font-body text-xs text-ink-soft">
          Confirmed directly against the contract at{" "}
          <code className="font-mono">{shorten(onchain.contractAddress)}</code> via{" "}
          <code className="font-mono">{onchain.rpcUrl}</code> — no trust in TrueCap&apos;s server.
        </p>
      )}

      {anchored && onchain.state === "idle" && !chainConfig().contractAddress && (
        <p className="mt-3 flex items-center gap-1 font-mono text-xs text-ink-soft">
          <ExternalLink className="h-3.5 w-3.5" /> set NEXT_PUBLIC_CONTRACT_ADDRESS to enable the trustless check.
        </p>
      )}
    </div>

      <FileMatch receipt={receipt} />
    </div>
  );
}

/** Trustless "is this the real file?" — hash a dropped file in-browser and
 *  compare it to the receipt's contentHash; on a match, confirm inclusion on-chain. */
function FileMatch({ receipt }: { receipt: Receipt }) {
  const [state, setState] = useState<"idle" | "hashing" | "match" | "mismatch">("idle");
  const [fileHash, setFileHash] = useState("");
  const [anchorOk, setAnchorOk] = useState<boolean | null>(null);
  const [drag, setDrag] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  async function handle(file: File) {
    setState("hashing");
    setAnchorOk(null);
    const h = await hashFile(file);
    setFileHash(h);
    if (h.toLowerCase() === receipt.contentHash.toLowerCase()) {
      setState("match");
      const args = receiptToOnChainArgs(receipt);
      if (args && chainConfig().contractAddress) {
        try {
          setAnchorOk((await verifyOnChain(args)).ok);
        } catch {
          setAnchorOk(null);
        }
      }
    } else {
      setState("mismatch");
    }
  }

  return (
    <div className="receipt p-6">
      <div className="font-display text-lg font-bold">Is this the real file?</div>
      <p className="mt-1 font-body text-sm text-ink-soft">
        Drop the file you want to check. It&apos;s hashed in your browser and compared to this receipt — nothing is uploaded.
      </p>

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDrag(true);
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDrag(false);
          const f = e.dataTransfer.files?.[0];
          if (f) handle(f);
        }}
        className={`mt-4 rounded-md border-2 border-dashed p-6 text-center transition-colors ${
          drag ? "border-seal bg-seal/5" : "border-rule bg-panel/40"
        }`}
      >
        <UploadCloud className="mx-auto h-6 w-6 text-ink-soft" />
        <button className="btn btn-ghost mt-3" type="button" onClick={() => inputRef.current?.click()}>
          Choose a file to check
        </button>
        <input
          ref={inputRef}
          type="file"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) handle(f);
          }}
        />
        {state === "hashing" && (
          <p className="mt-3 font-mono text-xs uppercase tracking-[0.2em] text-seal">hashing…</p>
        )}
      </div>

      {state === "mismatch" && (
        <div className="mt-4 rounded-md border border-flag/40 bg-flag/5 p-4">
          <VerifyStamp state="flagged" label="Not a match" />
          <p className="mt-3 font-body text-sm text-ink-soft">
            This file is <strong>not</strong> the content recorded in this receipt — different bytes (an edit, a
            re-save, or a different file). It cannot be passed off as the original.
          </p>
          <dl className="mt-3 space-y-2">
            <Line k="your file" v={fileHash} />
            <Line k="this receipt" v={receipt.contentHash} />
          </dl>
        </div>
      )}

      {state === "match" && (
        <div className="mt-4 rounded-md border border-seal/40 bg-seal/5 p-4">
          <VerifyStamp state="verified" label={anchorOk ? "Authentic" : "Exact match"} />
          <p className="mt-3 font-body text-sm text-ink-soft">
            Byte-for-byte the content in receipt <code className="font-mono">{receipt.id.slice(0, 8)}…</code>
            {anchorOk
              ? " — and its inclusion is confirmed directly on-chain. This is provably the original."
              : receipt.status === "anchored"
                ? ". Use “Verify on-chain” above to confirm the anchor trustlessly."
                : " (this receipt hasn’t been anchored yet — check back shortly)."}
          </p>
        </div>
      )}
    </div>
  );
}

function Scores({ scores }: { scores: Record<string, number> }) {
  const labels: Record<string, string> = {
    diffusion: "AI-generated",
    voiceClone: "voice clone",
    screenRecapture: "photo-of-screen",
    textEdit: "edited",
  };
  return (
    <div>
      <div className="eyebrow mb-2">tamper sniffer</div>
      <div className="grid gap-2 sm:grid-cols-2">
        {Object.entries(labels).map(([key, label]) => {
          const v = Math.max(0, Math.min(1, Number(scores?.[key] ?? 0)));
          return (
            <div key={key} className="flex items-center gap-2">
              <span className="w-28 shrink-0 font-mono text-[0.68rem] uppercase tracking-[0.1em] text-ink-soft">
                {label}
              </span>
              <span className="h-1.5 flex-1 rounded-full bg-ink/10">
                <span
                  className="block h-full rounded-full"
                  style={{ width: `${v * 100}%`, background: v > 0.6 ? "#C2381B" : "#0B6E4F" }}
                />
              </span>
              <span className="w-8 text-right font-mono text-[0.68rem] text-ink-soft">{v.toFixed(2)}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Line({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className="eyebrow shrink-0">{k}</dt>
      <dd className="hash text-right text-ink">{v}</dd>
    </div>
  );
}

function shorten(a: string) {
  return a.length > 12 ? `${a.slice(0, 6)}…${a.slice(-4)}` : a;
}
