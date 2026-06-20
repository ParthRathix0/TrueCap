# TrueCap — Cryptographic Receipts for Real Life

> Screenshots, voice notes, and chat logs you can actually trust. **Built on 0G.**

---

## The problem

Screenshots and recordings are everywhere we make decisions — disputes, journalism, moderation,
insurance claims, hiring, harassment reports, "proof" of a payment or a promise. Yet they are
**trivially faked**: edit the DOM, swap a number, splice audio, or just generate the whole thing
with AI. There is no cheap, universal way to prove that a piece of content **existed at a point in
time** and **hasn't been altered since** — without handing the content itself to some trusted company.

As generative AI gets better, "pics or it didn't happen" stops meaning anything.

## The idea

**TrueCap turns any capture into a cryptographic receipt.**

At the moment of capture we compute a fingerprint of the content and **anchor that fingerprint on a
public blockchain**. Later, anyone — with no account and no permission — can check a file against its
receipt and get a yes/no answer plus the exact time it was notarized.

Two properties make it useful:

- **Tamper-evident.** Change a single pixel or byte and the fingerprint no longer matches. The receipt
  proves the content is bit-for-bit what was captured.
- **Private by default.** The chain only ever sees a *hash*, never your content. The original (encrypted)
  lives in decentralized storage, and only the holder of the key can open it.

## How it works (conceptually)

1. **Capture & fingerprint.** On the user's device we hash the content (SHA-256) and, for images,
   compute a perceptual hash. The raw bytes never leave without being fingerprinted first.
2. **Notarize.** The fingerprint plus minimal metadata (kind, time, source) is sent to TrueCap. The
   encrypted original is stored; the user keeps the decryption key.
3. **Batch & anchor.** Many captures are combined into a single **Merkle tree** and only its **root**
   is written on-chain every ~30 seconds. Thousands of receipts cost one transaction — and the chain
   still never sees any individual fingerprint.
4. **Verify (trustlessly).** Anyone can recompute a capture's leaf and check its **Merkle proof**
   against the on-chain root *directly*, reading the blockchain themselves. They never have to trust
   TrueCap's servers.
5. **Tamper sniff.** An AI model gives an explainable verdict — is this likely AI-generated, a photo of
   a screen, a spliced voice, an edited screenshot? — so a receipt carries not just "unchanged since
   capture" but a signal about whether the *original* was already manipulated.

```
 capture ──▶ fingerprint ──▶ notarize ──▶ Merkle batch ──▶ anchor root on-chain
   (device)     (hash/pHash)    (+encrypt &     (every ~30s)      (public, timestamped)
                                 store original)
                                                                        │
 anyone ◀── yes/no + timestamp ◀── check Merkle proof against root ◀────┘
```

## Why 0G

TrueCap uses four parts of the 0G stack, each for what it's best at:

- **0G Chain** — anchors the Merkle roots. Cheap, EVM, public, timestamped.
- **0G Storage** — holds the **encrypted originals** and the public **batch manifests** that let anyone
  reconstruct the Merkle tree and re-derive any proof. This is the proof-availability layer.
- **0G Compute** — runs the **tamper sniffer** as **TEE-verified** inference, so the AI verdict itself
  comes with an attestation rather than being "trust us."
- **0G Chain (again)** — verification is just a read-only call, so a verifier needs nothing but a public RPC.

> Note: 0G **DA** (data availability for rollups) is intentionally *not* used — the batch manifest on
> 0G Storage already makes every proof publicly reconstructable, which is what TrueCap actually needs.

## Trust tiers

Not every capture is equally trustworthy, and TrueCap is honest about it. Each receipt carries a tier:

- **`native`** — captured by a TrueCap-attested client (e.g. the browser extension or a mobile app), the
  strongest signal that the bytes are what the device actually saw. *(Arrives with the extension.)*
- **`imported`** — a file the user supplied (drag-and-drop). Genuinely notarized and timestamped, but
  TrueCap can't vouch for what happened before it arrived.
- **`recapture`** — the sniffer flagged the content as likely a photo-of-a-screen, re-encoding, or fake.
  Still timestamped, but explicitly marked as suspect.

## What makes a TrueCap hard to fake

- You cannot **alter** a captured file without breaking its hash.
- You cannot **backdate** a receipt — the timestamp is the block's, not ours.
- You cannot **forge inclusion** — the Merkle root is on a public chain and the math is checkable by anyone.
- You cannot **quietly fabricate** a "clean" AI verdict — it's produced in a TEE with an attestation.
- The only thing a receipt deliberately *doesn't* claim is provenance for `imported` content — and it
  says so, via the trust tier.

## Use cases

- **Journalism & OSINT** — prove a screenshot of a now-deleted post existed at a time.
- **Trust & safety / moderation** — tamper-evident evidence for abuse and harassment reports.
- **Insurance & claims** — timestamped damage photos that can't be quietly edited later.
- **Agreements & receipts** — "you said you'd pay" chat logs that hold up.
- **AI-content disputes** — a verdict + attestation on whether media is likely synthetic.

## Roadmap

- **Phase 1 — Core (in build).** Smart contract + aggregator API + web capture/verify UI. Fully runnable
  locally; flips to real 0G Chain, Storage, and Compute by configuration.
- **Phase 2 — Native capture.** MV3 browser extension (and later mobile) for device-attested `native`
  captures, plus richer media models on 0G Compute.
- **Later.** Multiple independent aggregators for decentralization, embeddable verification badges, and
  organization/workspace features.

---

*This file is the **idea**. The end-to-end technical design and build plan live in*
[docs/superpowers/specs/2026-06-20-truecap-design.md](docs/superpowers/specs/2026-06-20-truecap-design.md).
