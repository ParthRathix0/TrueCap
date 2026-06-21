import Link from "next/link";
import { ArrowRight, FileCheck2 } from "lucide-react";
import { TierSeal, VerifyStamp } from "@/components/Badge";

export default function Home() {
  return (
    <main className="mx-auto max-w-5xl px-5">
      {/* Hero — thesis on the left, the receipt artifact on the right. */}
      <section className="grid gap-10 py-14 md:grid-cols-[1.05fr_0.95fr] md:items-center md:py-20">
        <div>
          <p className="eyebrow mb-4">Cryptographic receipts for real life</p>
          <h1 className="font-display text-5xl font-bold leading-[1.02] tracking-tight md:text-6xl">
            Make it
            <br />
            un-<span className="text-seal">fakeable</span>.
          </h1>
          <p className="mt-5 max-w-md font-body text-base leading-relaxed text-ink-soft">
            Screenshots, voice notes, and chat logs get a tamper-evident receipt the moment they&apos;re
            captured. Anyone can prove — with no account — that a file existed at a time and hasn&apos;t
            changed since. The chain only ever sees a hash.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/capture" className="btn btn-primary">
              Notarize a capture <ArrowRight className="h-4 w-4" />
            </Link>
            <Link href="/verify" className="btn btn-ghost">
              Verify a receipt
            </Link>
          </div>
        </div>

        {/* Sample receipt — the signature artifact. */}
        <div className="receipt mx-auto w-full max-w-sm p-6">
          <div className="flex items-start justify-between">
            <div>
              <div className="font-display text-lg font-bold">TrueCap</div>
              <div className="eyebrow">receipt · specimen</div>
            </div>
            <FileCheck2 className="h-6 w-6 text-seal" />
          </div>
          <hr className="dash-rule my-4" />
          <dl className="space-y-2">
            <Row k="content sha-256" v="0x2fb8…e8fa" />
            <Row k="merkle root" v="0xf5a4…e71d" />
            <Row k="batch" v="#0" />
            <Row k="anchored" v="block ts 1782016811" />
          </dl>
          <hr className="dash-rule my-4" />
          <div className="flex items-center justify-between">
            <TierSeal tier="imported" />
            <VerifyStamp state="verified" />
          </div>
        </div>
      </section>

      {/* How it works — a genuine 3-step sequence, so ordered markers carry meaning. */}
      <section className="border-t border-rule/70 py-12">
        <p className="eyebrow mb-6">how a receipt is made</p>
        <ol className="grid gap-6 md:grid-cols-3">
          <Step n="01" title="Capture & fingerprint" body="Your device hashes the bytes (SHA-256) before they go anywhere. A tamper sniffer scores how likely the original was manipulated." />
          <Step n="02" title="Batch & anchor" body="Thousands of fingerprints fold into one Merkle tree; only the root is written on 0G Chain. Cheap, public, timestamped." />
          <Step n="03" title="Verify, trustlessly" body="Anyone re-derives the leaf and checks the proof against the on-chain root directly — never trusting our servers." />
        </ol>
      </section>
    </main>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className="eyebrow">{k}</dt>
      <dd className="hash text-ink">{v}</dd>
    </div>
  );
}

function Step({ n, title, body }: { n: string; title: string; body: string }) {
  return (
    <li className="border-t-2 border-ink pt-3">
      <div className="font-mono text-sm text-seal">{n}</div>
      <h3 className="mt-1 font-display text-lg font-bold">{title}</h3>
      <p className="mt-2 font-body text-sm leading-relaxed text-ink-soft">{body}</p>
    </li>
  );
}
