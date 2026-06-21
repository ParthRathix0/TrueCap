import { CaptureBox } from "@/components/CaptureBox";

export default function CapturePage() {
  return (
    <main className="mx-auto max-w-2xl px-5 py-12">
      <p className="eyebrow mb-3">notarization counter</p>
      <h1 className="font-display text-4xl font-bold tracking-tight">Capture a receipt</h1>
      <p className="mt-3 max-w-prose font-body text-ink-soft">
        Your file is fingerprinted in the browser, encrypted, and queued into the next anchored batch.
        You&apos;ll get a receipt id to share and verify.
      </p>
      <div className="mt-8">
        <CaptureBox />
      </div>
    </main>
  );
}
