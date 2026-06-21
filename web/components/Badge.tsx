import { ShieldCheck, ShieldAlert, Camera } from "lucide-react";

type Tier = "native" | "imported" | "recapture" | string;

const TIER_COPY: Record<string, { label: string; sub: string; color: string }> = {
  native: { label: "NATIVE", sub: "device attested", color: "text-seal" },
  imported: { label: "IMPORTED", sub: "user supplied", color: "text-ink" },
  recapture: { label: "RECAPTURE", sub: "flagged suspect", color: "text-flag" },
};

/** Notary seal disc carrying the trust tier. */
export function TierSeal({ tier }: { tier: Tier }) {
  const t = TIER_COPY[tier] ?? TIER_COPY.imported;
  return (
    <div className={`seal ${t.color}`} role="img" aria-label={`Trust tier: ${t.label}`}>
      <div>
        <div className="font-mono text-[0.62rem] uppercase tracking-[0.16em] opacity-70">tier</div>
        <div className="font-display text-base font-bold leading-tight">{t.label}</div>
        <div className="font-mono text-[0.5rem] uppercase tracking-[0.12em] opacity-70">{t.sub}</div>
      </div>
    </div>
  );
}

type StampState = "verified" | "pending" | "flagged";

/** Ink stamp that lands on successful on-chain verification. */
export function VerifyStamp({ state, label }: { state: StampState; label?: string }) {
  if (state === "pending") {
    return (
      <span className="font-mono text-xs uppercase tracking-[0.2em] text-ink-soft">awaiting anchor…</span>
    );
  }
  const flagged = state === "flagged";
  return (
    <span className={`stamp animate-stampIn ${flagged ? "flag" : ""}`}>
      {flagged ? <ShieldAlert className="mr-2 h-4 w-4" /> : <ShieldCheck className="mr-2 h-4 w-4" />}
      {label ?? (flagged ? "Not verified" : "Verified on-chain")}
    </span>
  );
}

/** Small inline sniffer-verdict tag. */
export function VerdictTag({ verdict, teeVerified }: { verdict: string; teeVerified?: boolean }) {
  const color =
    verdict === "clean" ? "text-seal" : verdict === "fake" ? "text-flag" : "text-amber-700";
  return (
    <span className={`inline-flex items-center gap-1 font-mono text-xs uppercase tracking-[0.12em] ${color}`}>
      <Camera className="h-3.5 w-3.5" />
      {verdict}
      {teeVerified ? <span className="text-ink-soft">· TEE</span> : null}
    </span>
  );
}
