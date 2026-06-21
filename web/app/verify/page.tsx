"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";

export default function VerifyIndex() {
  const router = useRouter();
  const [id, setId] = useState("");

  return (
    <main className="mx-auto max-w-2xl px-5 py-12">
      <p className="eyebrow mb-3">verification desk</p>
      <h1 className="font-display text-4xl font-bold tracking-tight">Verify a receipt</h1>
      <p className="mt-3 max-w-prose font-body text-ink-soft">
        Enter a receipt id to pull its on-chain proof. Verification is public — no account, and you can
        re-check the proof against the chain yourself.
      </p>
      <form
        className="mt-8 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (id.trim()) router.push(`/verify/${id.trim()}`);
        }}
      >
        <input
          value={id}
          onChange={(e) => setId(e.target.value)}
          placeholder="receipt id (e.g. 87bbb4ee…)"
          className="flex-1 rounded-md border border-rule bg-white px-3 py-2 font-mono text-sm outline-none focus:border-seal"
          aria-label="Receipt id"
        />
        <button className="btn btn-primary" type="submit">
          <Search className="h-4 w-4" /> Look up
        </button>
      </form>
    </main>
  );
}
