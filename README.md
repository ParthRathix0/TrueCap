# TrueCap — Cryptographic Receipts for Real Life

> Make screenshots, voice notes, and chat logs **tamper‑evident**. Every capture gets a
> cryptographic receipt anchored on **0G Chain**, with its encrypted original on **0G Storage**
> and an AI tamper verdict from **0G Compute**. Anyone can verify — no account, no trust in us.

- **App (UI):** https://truecap-0g.vercel.app
- **API:** https://truecap-api-production.up.railway.app
- **Contract:** `0x63510d487EF6a1CFe2A838b925fCbc771cc32E98` on **0G Galileo testnet** (chain `16602`)

---

## The problem

Screenshots and recordings decide disputes, claims, moderation cases, and news — yet they're
trivially faked, and generative AI makes "pics or it didn't happen" meaningless. There's no cheap,
universal way to prove a file **existed at a point in time** and **hasn't been altered since**,
without handing the content to a trusted company.

## The idea

TrueCap turns any capture into a **cryptographic receipt**. At capture time we fingerprint the
content (SHA‑256) and anchor that fingerprint on a public chain. Later, **anyone** can check a file
against its receipt and get a yes/no answer plus the exact notarization time. The chain only ever
sees a hash — **privacy by default**.

```
capture ─▶ SHA-256 + tamper-sniff ─▶ encrypt ─▶ 0G Storage
                                           │
        many captures ─▶ Merkle tree ─▶ anchor ROOT on 0G Chain (every ~30s)
                                           │
   anyone ◀─ yes/no + timestamp ◀─ check Merkle proof against the on-chain root
```

## Built on 0G

| 0G layer | How TrueCap uses it |
|---|---|
| **0G Chain** | `TrueCapAnchor.sol` anchors Merkle roots of batched content hashes. Verification is a read‑only `verifyInclusion(...)` call — fully **trustless**, no backend required. |
| **0G Storage** | Holds the **encrypted originals** and the public **batch manifests** (`0g://…`) that let anyone reconstruct the Merkle tree and re‑derive any proof. |
| **0G Compute** | The **tamper sniffer**: local forensic signals (entropy, JPEG‑ELA, perceptual hash, EXIF) are sent to a TEE model on the 0G Compute **Router** for an explainable verdict; falls back to a local heuristic so notarization never blocks. |

## Features

- **One Merkle root per batch** — thousands of receipts cost a single transaction; the chain never sees an individual fingerprint.
- **Trustless verification** — the web app re‑checks inclusion **directly against the contract** over a public RPC. No trust in TrueCap's servers.
- **"Is this the real file?"** — drop any file on a receipt page; it's hashed **in your browser** and compared to the receipt. An edited or re‑saved file is provably rejected.
- **Tamper sniffer** — every capture gets a verdict (clean / suspicious / fake) with explainable scores.
- **Trust tiers** — `imported` (user‑supplied) vs **`native`** (captured by the TrueCap **browser extension**, which **Ed25519‑signs** each capture so the backend can prove provenance before granting the tier).
- **Encrypted at rest** — originals are encrypted (ChaCha20‑Poly1305); the one‑time key is shown to the user and never stored. Verification needs only hashes, not the key.

## Architecture

```
packages/core ── hashing · canonical metadata · OZ Merkle · Ed25519 attestation (one source of truth)
   │ used by ↓                         matches ↓                       used by ↓
contracts/ TrueCapAnchor.sol     backend/ (Express + worker)      extension/ (MV3)
 anchorBatch · verifyInclusion   notarize → sniff → encrypt →      capture → sign → notarize
                                 store → 30s batch → anchor
                                   │ adapters: storage · sniffer · chain (0G by config)
web/ (Next.js) ── capture + verify UI, trustless on-chain re-check, in-browser file match
```

Storage / sniffer / chain sit behind swappable adapters; the same code runs **local‑first**
(Hardhat + filesystem + heuristic, zero credentials) or against **0G** by configuration.

## Repository layout

```
packages/core/   shared hashing, OZ Merkle, attestation — the crypto source of truth
contracts/       Hardhat: TrueCapAnchor.sol + tests (incl. JS↔Solidity cross-proof) + deploy
backend/         Express API, adapters (storage/chain/sniffer), batch worker, SQLite
web/             Next.js capture + verify UI (deployed to Vercel)
extension/       MV3 browser extension — native, Ed25519-attested captures
docs/DESIGN.md   design + key decisions ·  DEPLOY.md  production runbook ·  Idea.md  the concept
```

## Run locally (no credentials)

Requires **Node ≥ 20** (see `.nvmrc`) and **pnpm**.

```bash
pnpm install
cp .env.example .env                 # runs local-first as-is

pnpm chain                           # terminal A: local Hardhat chain
pnpm deploy:local                    # writes contracts/deployments/localhost.json
pnpm dev:backend                     # terminal B: API + batch worker
pnpm dev:web                         # terminal C: UI on http://localhost:3000
```

Capture a file → within ~30s the receipt shows **anchored** → **Verify on‑chain** returns ok →
drop the same file into **"Is this the real file?"** → **Authentic**.

To target **0G testnet** instead, set `OG_ENABLED=true` + a funded `DEPLOYER_PRIVATE_KEY` and run
`pnpm deploy:galileo`. Full production deploy (Vercel + Railway) is in **[DEPLOY.md](https://github.com/ParthRathix0/TrueCap/blob/master/DEPLOY.md)**.

## Tests

```bash
pnpm -r test     # 51 tests — core 13 · contracts 5 · backend 29 · web 3 · extension 1
```

The contract suite includes a **cross‑language test**: a Merkle proof built in JS by `@truecap/core`
verifies inside Solidity — the guarantee that off‑chain and on‑chain agree.

## Tech stack

TypeScript · Solidity 0.8.24 + OpenZeppelin · Hardhat · ethers v6 · `@openzeppelin/merkle-tree` ·
`@noble/hashes` / `@noble/ed25519` · Express + better‑sqlite3 + sharp · Next.js 14 + Tailwind ·
`@0gfoundation/0g-ts-sdk` (0G Storage) · 0G Compute Router (OpenAI‑compatible).

## Links

- **Concept:** [Idea.md](https://github.com/ParthRathix0/TrueCap/blob/master/Idea.md)
- **Design & decisions:** [docs/DESIGN.md](https://github.com/ParthRathix0/TrueCap/blob/master/docs/DESIGN.md)
- **Deploy runbook:** [DEPLOY.md](https://github.com/ParthRathix0/TrueCap/blob/master/DEPLOY.md)
- **Browser extension:** [extension/README.md](https://github.com/ParthRathix0/TrueCap/blob/master/extension/README.md)
