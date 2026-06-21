"use client";

import { useCallback, useRef, useState } from "react";
import Link from "next/link";
import { UploadCloud, KeyRound, ArrowRight, AlertTriangle } from "lucide-react";
import { hashFile, perceptualHash, kindOf } from "@/lib/hash";
import { notarize, type NotarizeResponse } from "@/lib/api";
import { TierSeal, VerdictTag } from "@/components/Badge";

type Status = "idle" | "hashing" | "uploading" | "done" | "error";

export function CaptureBox() {
  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState<string>("");
  const [result, setResult] = useState<(NotarizeResponse & { contentHash: string; fileName: string }) | null>(null);
  const [drag, setDrag] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const handle = useCallback(async (file: File) => {
    try {
      setError("");
      setResult(null);
      setStatus("hashing");
      const contentHash = await hashFile(file);
      const pHash = await perceptualHash(file);
      setStatus("uploading");
      const res = await notarize(file, {
        kind: kindOf(file),
        source: "imported",
        capturedAt: Date.now(),
        perceptualHash: pHash,
      });
      setResult({ ...res, contentHash, fileName: file.name });
      setStatus("done");
    } catch (e) {
      setError((e as Error).message || "Something went wrong");
      setStatus("error");
    }
  }, []);

  return (
    <div className="space-y-6">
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
        className={`rounded-md border-2 border-dashed p-10 text-center transition-colors ${
          drag ? "border-seal bg-seal/5" : "border-rule bg-panel/40"
        }`}
      >
        <UploadCloud className="mx-auto h-8 w-8 text-ink-soft" />
        <p className="mt-3 font-display text-lg font-bold">Feed a file to the notary</p>
        <p className="mt-1 font-body text-sm text-ink-soft">
          Drop a screenshot, voice note, or document. It&apos;s hashed in your browser first.
        </p>
        <button className="btn btn-ghost mt-5" onClick={() => inputRef.current?.click()} type="button">
          Choose a file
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
        {(status === "hashing" || status === "uploading") && (
          <p className="mt-4 font-mono text-xs uppercase tracking-[0.2em] text-seal">
            {status === "hashing" ? "fingerprinting…" : "notarizing…"}
          </p>
        )}
      </div>

      {status === "error" && (
        <div className="flex items-start gap-2 rounded-md border border-flag/40 bg-flag/5 p-4 text-sm text-flag">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span className="font-mono">{error}</span>
        </div>
      )}

      {result && (
        <div className="receipt animate-feed p-6">
          <div className="flex items-start justify-between">
            <div>
              <div className="font-display text-lg font-bold">Receipt issued</div>
              <div className="eyebrow break-all">{result.fileName}</div>
            </div>
            <VerdictTag verdict={result.sniffer.verdict} teeVerified={result.sniffer.teeVerified} />
          </div>
          <hr className="dash-rule my-4" />
          <dl className="space-y-2">
            <Line k="receipt id" v={result.id} />
            <Line k="content sha-256" v={result.contentHash} />
            <Line k="leaf" v={result.leaf} />
            <Line k="status" v="pending anchor (≈30s)" />
          </dl>
          <hr className="dash-rule my-4" />
          <div className="flex items-center justify-between gap-4">
            <TierSeal tier={result.tier} />
            <Link href={`/verify/${result.id}`} className="btn btn-primary">
              Track &amp; verify <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          {/* Tear-off stub: the one-time decryption key. */}
          <div className="mt-6">
            <hr className="dash-rule" />
            <div className="mt-3 rounded-md border border-amber-600/40 bg-amber-500/5 p-4">
              <div className="flex items-center gap-2 text-amber-800">
                <KeyRound className="h-4 w-4" />
                <span className="font-mono text-xs uppercase tracking-[0.18em]">decryption key — save this now</span>
              </div>
              <p className="mt-2 font-body text-xs text-ink-soft">
                We never store it. Without it the encrypted original can&apos;t be reopened. Verification doesn&apos;t need it.
              </p>
              <code className="mt-2 block break-all rounded bg-ink/5 p-2 font-mono text-xs text-ink">
                {result.decryptionKey}
              </code>
            </div>
          </div>
        </div>
      )}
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
