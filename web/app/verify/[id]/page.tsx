import { Verifier } from "@/components/Verifier";

export default function VerifyReceipt({ params }: { params: { id: string } }) {
  return (
    <main className="mx-auto max-w-2xl px-5 py-12">
      <p className="eyebrow mb-3">receipt lookup</p>
      <h1 className="mb-8 font-display text-3xl font-bold tracking-tight">Verification</h1>
      <Verifier id={params.id} />
    </main>
  );
}
