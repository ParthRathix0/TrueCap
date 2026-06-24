# TrueCap Browser Extension (Phase 2 — the `native` tier)

An MV3 browser extension that captures pixels/bytes **directly from the live browser**, signs
them with a per-install Ed25519 key, and notarizes them through the existing TrueCap backend so
they earn the strongest trust tier: **`native`**.

Phase 1 (core, contract, backend, web) only produced `imported` captures — files a user uploads,
whose history TrueCap can't vouch for. This extension is the piece that captures the bytes itself
and cryptographically binds them to where and when they were taken.

## What it does

- **Capture this tab** — screenshots the visible tab (`chrome.tabs.captureVisibleTab`) and notarizes it.
- **Right-click → TrueCap this image / this page** — context-menu capture; image bytes are fetched
  by the service worker (so we hash the real image, not re-encoded canvas pixels).
- **Popup** — a capture button plus your recent receipts, each linking to the web verify page.
- **Options** — set the backend API URL and the web app URL for receipt links.

Every capture shows up tagged **`native ✓`** once the backend verifies its signature.

## The trust model (and its honest limits)

`native` here means: *"captured directly by a TrueCap extension instance from a live page, and
signed by that instance."* On install the extension generates an Ed25519 keypair and keeps the
private key in `chrome.storage.local`. For each capture it signs a canonical statement binding the
content hash, URL, title, timestamp, and its public key. The backend rebuilds that exact statement
and verifies the signature before awarding the tier.

This is strictly stronger than an upload, but it is **not** a hardware root of trust — the key lives
in extension storage, not a secure enclave. A future `native+` tier could use WebAuthn / a platform
key for real hardware attestation. The verify page states this plainly next to the `native` seal.

## How it connects to the rest of TrueCap

```
extension: capture bytes
  → sha256(bytes)                                     (@truecap/core)
  → sign({contentHash, url, title, capturedAt, pubKey})   (Ed25519)
  → POST /api/notarize  (multipart: file + signed meta)
backend:
  → recompute sha256, rebuild the SAME canonical statement, Ed25519-verify
  → valid → tier "native" (provenance bound into metadataHash → on-chain leaf)
  → invalid → downgrade to "imported"
  → batch + anchor Merkle root on 0G   (unchanged Phase 1 pipeline)
```

The canonical statement lives in `@truecap/core` (`attestationStatement()`) so the signer and the
verifier import the *same* function — if it ever drifted, every native capture would silently
downgrade.

## Backend changes that ship with this phase

- `packages/core/src/attestation.ts` — the shared canonical statement (source of truth).
- `backend/src/services/attestation.ts` — `verifyAttestation()` (Ed25519).
- `backend/src/routes/notarize.ts` — accepts `url`, `title`, `extensionPubKey`, `deviceAttestation`.
- `backend/src/services/notarize.ts` — verifies, sets the `native` tier, binds provenance into the hash.
- `backend/src/db/schema.ts` — idempotent `source_url` / `source_title` / `attested` columns.
- `backend/src/routes/verify.ts` — surfaces those fields on the receipt.

## Build & load

```bash
# from the repo root
pnpm install
pnpm --filter @truecap/core build     # extension imports the BUILT core
pnpm --filter truecap-extension build # outputs extension/dist
```

Then in Chrome: `chrome://extensions` → enable **Developer mode** → **Load unpacked** →
select `extension/dist`.

Configure the URLs via the extension's Options page (defaults: API `http://localhost:8080`,
web `http://localhost:3000`).

## Verify it works

1. Run the Phase 1 stack (chain + `pnpm dev:backend` + `pnpm dev:web`).
2. Open a page → TrueCap icon → **Capture this tab**.
3. Receipt shows **`native ✓`**; open it → wait ~30s for the batch → **Verify on-chain** → `ok`.
4. Tamper check: corrupt the signature in `src/lib/sign.ts`, rebuild, capture again → the receipt
   must come back **`imported`** (proves the verifier is real). Undo and rebuild afterward.

## Tests

```bash
pnpm --filter truecap-extension test   # Ed25519 sign ↔ verify round-trip + tamper rejection
pnpm --filter truecap-backend test     # includes verifyAttestation unit tests
```

## Project layout

```
extension/
├── manifest.config.ts        # MV3 manifest (CRXJS)
├── vite.config.ts            # Vite + @crxjs/vite-plugin
├── src/
│   ├── background.ts         # service worker: menus, capture, sign, notarize, persist
│   ├── lib/
│   │   ├── hash.ts           # sha256 (re-uses @truecap/core)
│   │   ├── sign.ts           # Ed25519 keygen + sign the canonical statement
│   │   ├── storage.ts        # keypair, settings, recent receipts (chrome.storage)
│   │   └── api.ts            # multipart notarize client
│   ├── popup/                # capture button + recent receipts
│   └── options/              # API / web base URLs
└── test/                     # vitest
```

## Tech notes

- `@noble/ed25519` v2.3 — keygen is `ed.utils.randomPrivateKey()`; `signAsync` / `verifyAsync`
  need no sha512 hook.
- `host_permissions: ["<all_urls>"]` lets the service worker fetch right-clicked image bytes across
  origins. Narrow this before any public release.
