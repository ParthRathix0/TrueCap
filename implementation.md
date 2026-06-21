# TrueCap — Implementation Status & Phase 2 Plan

This document records what is built (Phase 1) and specifies, in detail, what Phase 2 is
(the browser extension) so it can be picked up and implemented directly.

---

## Phase 1 — DONE ✅

Refined idea → spec → plan → TDD build → live acceptance → deployed to 0G Galileo testnet.

- **`@truecap/core`** — sha256, canonical metadata, OpenZeppelin Merkle (one source of truth). 10 tests.
- **`contracts/TrueCapAnchor.sol`** — anchors Merkle roots; `verifyInclusion` derives the leaf. 5 tests incl. a **cross-language test** (a JS proof verifies inside Solidity).
- **`backend/`** — notarize → sniff → encrypt (ChaCha20-Poly1305) → store → 30s batch → anchor; verify routes with a trustless re-check; swappable storage/sniffer/chain adapters (local ⇄ 0G by config). 25 tests.
- **`web/`** — Next.js capture + verify UI with an in-browser, trustless on-chain re-check. Security-paper "receipt" design. 3 tests.
- **0G Compute** — tamper sniffer wired to the 0G Compute **Router** (OpenAI-compatible). `COMPUTE_ENABLED=true`; gracefully falls back to a local heuristic on any error. *(Currently 402 until the pc.0g.ai Router account is funded.)*
- **Live testnet:** contract `0x63510d487EF6a1CFe2A838b925fCbc771cc32E98` (chain 16602). A real capture was anchored (tx `0x682ffaa…`) with its manifest on **0G Storage** (`0g://0x19c759…`) and `verifyInclusion` returned **ok=true**.

Run it: see [README.md](README.md). Tests: `pnpm -r test` (43 green).

**Trust tiers today:** captures are `imported` (a user-supplied file). `native` exists in the
schema but isn't produced yet — that is exactly what Phase 2 adds.

---

## Phase 2 — Browser Extension (the `native` tier)

### Goal

An MV3 browser extension that produces **`native`, attested** captures **directly from the live
browser** and notarizes them through the existing `POST /api/notarize`. This is the strongest trust
tier because TrueCap captures the bytes itself rather than accepting an uploaded file whose history
it can't vouch for.

### The honest trust model — what `native` means

A browser extension **cannot** do hardware-rooted attestation. So `native` here means:

> "Captured directly by the TrueCap extension from a live browser page, and signed by that
> extension instance."

Mechanism (**extension-signed attestation** — the recommended model):

1. On install, the extension generates an **Ed25519 keypair** and stores the private key in
   `chrome.storage.local` (extension-sandboxed). The public key is its identity.
2. For each capture it signs a canonical statement
   `{ contentHash, url, title, capturedAt, extensionPubKey }` → `deviceAttestation` (base64 sig).
3. The backend **verifies** the signature against the embedded pubkey *and* recomputes
   `contentHash` from the uploaded bytes; only a valid match earns tier **`native`**. Otherwise it
   is downgraded to `imported`.

**Be honest in the UI:** this proves *a TrueCap extension instance captured this from a real page
at a time and bound the metadata to the content* — strictly stronger than an upload, but **not** a
hardware root of trust (the key lives in extension storage, not a secure enclave). State this on the
verify page next to the `native` seal.

*Alternatives considered:* **provenance-only** (no signature — weaker, "captured by extension"
only) and **WebAuthn/platform key** (TPM/secure-enclave signing — real hardware attestation, but
awkward in MV3; a future upgrade, `native+` tier).

### What it captures (Phase 2 scope)

1. **Visible tab screenshot** — `chrome.tabs.captureVisibleTab` (rendered pixels of the current
   tab). The core "screenshot you can trust." `kind: "image"`.
2. **Right-click an image** — context-menu "TrueCap this image" → fetch the image's actual bytes,
   hash + notarize them. `kind: "image"`.

*Deferred to a later 2.x:* full-page scroll-and-stitch capture; DOM/HTML snapshot for chat-log
evidence (`kind: "text"`); region select.

### UX & triggers

- **Toolbar popup** (React): a "Capture this tab" button + a list of recent receipts, each linking
  to the web verify page (`/verify/:id`). Reuse the Phase 1 receipt/seal aesthetic.
- **Context menu:** "TrueCap this page" and "TrueCap this image".
- **Options page:** API base URL (default `http://localhost:8080`) and web base URL for receipt
  links (default `http://localhost:3000`).
- **After capture:** popup/toast shows the receipt id + "View receipt" link.

### MV3 architecture

```
extension/
├── manifest.json            # MV3: action(popup), background(service_worker),
│                            # permissions: activeTab, tabs, contextMenus, scripting, storage
│                            # host_permissions: <API origin>
├── vite.config.ts           # @crxjs/vite-plugin (MV3 build + HMR)
├── package.json
├── src/
│   ├── background.ts        # service worker: context menus, captureVisibleTab,
│   │                        #   sign, POST /api/notarize, persist recent receipts
│   ├── content/
│   │   └── imageCapture.ts  # fetch a right-clicked image's bytes (and later DOM snapshot)
│   ├── popup/
│   │   ├── popup.html  ·  main.tsx  ·  Popup.tsx
│   ├── options/
│   │   ├── options.html  ·  Options.tsx
│   └── lib/
│       ├── hash.ts          # sha256 — reuse @truecap/core (bundled)
│       ├── sign.ts          # Ed25519 keygen/sign via @noble/ed25519 (or WebCrypto)
│       ├── attestation.ts   # canonical statement string (must match backend verifier)
│       ├── api.ts           # notarize client (multipart)
│       └── storage.ts       # keypair + recent receipts in chrome.storage
└── test/                    # vitest unit tests
```

### Data flow

```
capture pixels/bytes
  → sha256(bytes)                         (client, @truecap/core)
  → sign({contentHash,url,title,capturedAt,extensionPubKey})   (Ed25519)
  → POST /api/notarize  (multipart: file + meta)
        meta = { kind:"image", source:"native", capturedAt, url, title,
                 extensionPubKey, deviceAttestation }
  → { id, ... }  → store recent + show "View receipt" → /verify/:id
```

### Backend changes required (small, additive — keep Phase 1 green)

1. **`MetaSchema`** (`backend/src/routes/notarize.ts`): add optional `url`, `title`,
   `extensionPubKey`, keep `deviceAttestation`.
2. **New `backend/src/services/attestation.ts`**: `verifyAttestation({contentHash, url, title,
   capturedAt, extensionPubKey, deviceAttestation}): boolean` — Ed25519 verify over the **same**
   canonical statement the extension signs (share the exact string format; consider moving it into
   `@truecap/core` so both sides import it).
3. **`notarizeCapture`** (`backend/src/services/notarize.ts`): when `source==="native"`, require a
   valid attestation to keep `native`; else set `imported`. Fold `url`/`title`/`extensionPubKey`/
   `attested` into the canonical **metadata** object so they're bound into `metadataHash` (and thus
   the on-chain leaf).
4. **`tierFrom`**: `native` survives only with `attested === true` (and not flagged by the sniffer).
5. *(Optional, not MVP)* an extension-pubkey registry (`/api/extensions`) if you want to allow-list
   known installs; self-asserted pubkey + signature is sufficient for the MVP (it binds metadata to
   content; it does not by itself prove *which* human).
6. **Web verify page**: show `url`/`title` and an honest "extension-attested (not hardware)" note by
   the `native` seal.

### Build tooling

- New `extension/` workspace using **Vite + `@crxjs/vite-plugin`** (MV3 build, HMR, manifest
  generation), React + TS for popup/options. Bundle `@truecap/core` for hashing. Output to
  `extension/dist` → load unpacked in Chrome.
- Add to `pnpm-workspace.yaml` and root scripts (`dev:ext`, `build:ext`).

### Testing

- **Unit (vitest):** Ed25519 sign/verify round-trip; canonical attestation statement determinism;
  hash equals `@truecap/core`; api client with mocked `fetch`.
- **Backend:** `verifyAttestation` unit; integration — a valid signature yields tier `native`, a
  tampered hash/sig downgrades to `imported`.
- **Manual QA:** load unpacked → capture a tab → receipt shows `native` + attested → on-chain verify
  ok. (No headless e2e for the extension in the MVP.)

### Security / honesty notes

- The Ed25519 private key in `chrome.storage.local` is extension-sandboxed but **not** hardware-
  backed; a local attacker could extract it. `native` = provenance + extension signature, **not**
  hardware attestation. Say so plainly in the UI.
- The signed statement includes `contentHash` + `capturedAt` + `url`; the backend re-hashes the
  uploaded bytes and checks the signature, preventing replay onto different content.
- `captureVisibleTab` returns rendered pixels; it cannot capture content a page itself can't render
  (e.g., cross-origin iframes) — a browser limitation, not a TrueCap one.

### Milestones / task breakdown

| # | Milestone | Output |
|---|---|---|
| E0 | Extension scaffold | Vite MV3 + React popup builds, loads unpacked |
| E1 | Crypto lib (+ tests) | `hash.ts`, `sign.ts`, `attestation.ts` — Ed25519 + canonical statement |
| E2 | Backend attestation (+ tests) | meta schema, `verifyAttestation`, `native` tier, metadata binding |
| E3 | Background worker | captureVisibleTab → sign → notarize → persist receipts |
| E4 | Popup UI | capture button + recent receipts (receipt aesthetic) |
| E5 | Context menus | "TrueCap this page" / "this image" (+ content script for image bytes) |
| E6 | Options page | API + web base URLs |
| E7 | Wire-up + manual acceptance + docs | runbook; verify `native` end-to-end on testnet |

### Open questions to confirm when Phase 2 starts

1. **Attestation model** — extension-signed (recommended) vs provenance-only vs WebAuthn.
2. **Capture scope** — confirm {visible tab, right-click image}; add full-page / DOM now or later?
3. **Pubkey handling** — self-asserted (MVP) vs a backend registry of known installs.

### Workflow note

When Phase 2 begins, run it through the same loop used for Phase 1: **brainstorming → writing-plans
→ executing-plans (TDD)**, with a spec committed under `docs/superpowers/specs/` and a plan under
`docs/superpowers/plans/`. This document is the seed for that brainstorm.
