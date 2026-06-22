# TrueCap

**Cryptographic receipts for real life.** Make screenshots, voice notes, and chat logs
tamper-evident by anchoring Merkle roots of their content hashes on **0G Chain**, with the
encrypted originals on **0G Storage** and an AI tamper verdict from **0G Compute**.

- The idea: [Idea.md](Idea.md)
- Design spec: [docs/superpowers/specs/2026-06-20-truecap-design.md](docs/superpowers/specs/2026-06-20-truecap-design.md)
- Build plan: [docs/superpowers/plans/2026-06-21-truecap-phase1.md](docs/superpowers/plans/2026-06-21-truecap-phase1.md)

Runs **local-first** (no credentials, no funds); flips to the 0G Galileo testnet by configuration.

## Architecture

```
@truecap/core ── hashing · canonical metadata · OZ Merkle (one source of truth)
      │                used by ↓                          matches ↓
   backend (Express)                               contracts (TrueCapAnchor.sol)
   notarize → sniff → encrypt → store              anchorBatch() / verifyInclusion()
   → batch (30s) → anchor root on chain
      │ adapters: storage · sniffer · chain (local ⇄ 0G by config)
   web (Next.js): /capture issues receipts, /verify re-checks inclusion
   trustlessly against the chain via a public RPC.
```

Storage, sniffer, and chain sit behind swappable adapters; 0G SDKs are lazy-imported so
local-first never loads them. Encryption is ChaCha20-Poly1305 (Node `crypto`); a fresh key
per capture is returned once to the user and never persisted.

## Requirements

- **Node ≥ 20** (see `.nvmrc`) and **pnpm**.
- `cp .env.example .env` — it runs in local-first mode with zero edits.

```bash
pnpm install
```

## Run locally (no credentials)

Four terminals (or use the root scripts):

```bash
# 1) local chain (chainId 31337)
pnpm chain

# 2) deploy the contract (writes contracts/deployments/localhost.json)
pnpm deploy:local

# 3) API + batch worker on :8080
pnpm dev:backend          # tip: BATCH_INTERVAL_MS=3000 pnpm dev:backend  for a faster demo

# 4) web UI on :3000  (point the browser verify at the local chain + contract)
NEXT_PUBLIC_CONTRACT_ADDRESS=0x5FbDB2315678afecb367f032d93F642f64180aa3 \
NEXT_PUBLIC_RPC_URL=http://127.0.0.1:8545 \
pnpm dev:web
```

Open http://localhost:3000 → **Capture** a file → within ~30s the receipt shows **anchored** →
**Verify on-chain** confirms inclusion directly against the contract.

Headless smoke of the whole pipeline (notarize → anchor → verifyInclusion):

```bash
pnpm e2e:local            # requires chain + backend running; prints VERIFIED ok=true
```

## Go to the 0G Galileo testnet

```bash
# in .env:
OG_ENABLED=true
DEPLOYER_PRIVATE_KEY=0x...        # fund via https://faucet.0g.ai
# optional real TEE tamper sniffer (0G Compute Router):
COMPUTE_ENABLED=true
ZEROG_COMPUTE_API_KEY=sk-...      # from https://pc.0g.ai

pnpm deploy:galileo               # writes contracts/deployments/galileo.json
pnpm dev:backend
```

To upload encrypted blobs/manifests to real 0G Storage, install the SDK in the backend:
`pnpm --filter truecap-backend add @0gfoundation/0g-ts-sdk`.

## Tests

```bash
pnpm -r test     # core (10) + contracts (5) + backend (25) + web (3)
```

The contract suite includes a **cross-language test**: a Merkle proof built in JS by
`@truecap/core` verifies inside Solidity — the guarantee that off-chain and on-chain agree.

## Layout

```
packages/core/   shared hashing + OZ Merkle (the crypto source of truth)
contracts/       Hardhat: TrueCapAnchor.sol + tests + deploy
backend/         Express API, adapters, sniffer, batch worker, SQLite
web/             Next.js capture + verify UI (trustless on-chain re-check)
```

## Status

Phase 1 (core) complete and runnable. Phase 2: an MV3 browser extension for native,
device-attested captures (the `native` trust tier), which reuses `/api/notarize`.

## Phase 2 — Native tier (browser extension)

An MV3 browser extension captures bytes directly from the live browser, signs them with a
per-install Ed25519 key, and notarizes them to earn the strongest `native` trust tier.
See [`extension/README.md`](extension/README.md) for full details.