# TrueCap

Cryptographic receipts for real life — make screenshots, voice notes, and chat logs
tamper-evident by anchoring Merkle roots of their content hashes on **0G Chain**, with
encrypted originals on **0G Storage** and an AI tamper verdict from **0G Compute**.

- **The idea:** [Idea.md](Idea.md)
- **Design spec:** [docs/superpowers/specs/2026-06-20-truecap-design.md](docs/superpowers/specs/2026-06-20-truecap-design.md)
- **Build plan:** [docs/superpowers/plans/2026-06-21-truecap-phase1.md](docs/superpowers/plans/2026-06-21-truecap-phase1.md)

## Status

Phase 1 (core) under active construction: `@truecap/core`, the `TrueCapAnchor` contract,
the aggregator backend, and the capture/verify web app. Runs **local-first** (no credentials);
flips to the 0G Galileo testnet by configuration.

## Requirements

- Node ≥ 20 (see `.nvmrc`) and pnpm.

## Quick start (local-first)

```bash
pnpm install
# (full runbook lands with Milestone M5 — see the build plan)
```

Copy `.env.example` to `.env` (already gitignored). It runs in local-first mode with zero edits.
