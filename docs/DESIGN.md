# TrueCap — Design Spec (Phase 1)

> Cryptographic receipts for real life. Screenshots, voice notes, and chat logs made
> tamper-evident by anchoring Merkle roots of their content hashes on 0G Chain, with the
> encrypted originals on 0G Storage and an AI tamper verdict from 0G Compute.

- **Status:** Approved for planning
- **Date:** 2026-06-20
- **Supersedes:** the inline design in `Idea.md` (kept for reference; this spec is authoritative)

---

## 1. Goals & Non-Goals

### Goals (Phase 1)
1. A **runnable end-to-end** system: capture a file → notarize → batch-anchor on chain → publicly verify inclusion.
2. **Local-first**: runs fully offline (local Hardhat node + filesystem storage + local heuristic sniffer) with **zero credentials**.
3. **0G-ready**: the same code paths run against real 0G Chain, 0G Storage, and 0G Compute when `OG_ENABLED=true` and a funded key is supplied — selected purely by config, no code changes.
4. **Trustless verification**: anyone can recompute a leaf and check inclusion **directly on-chain** via a public read-only RPC, without trusting the TrueCap backend.
5. **Real tamper detection**: explainable local signals fused into a verdict; when 0G Compute is enabled, the verdict comes from a TEE-verified model inference.

### Non-Goals (Phase 1)
- The MV3 **browser extension** (Phase 2; it reuses `/api/notarize` and adds the `native` trust tier).
- **0G DA** integration. DA is rollup data-availability; it is the wrong tool here. The batch *manifest on 0G Storage* is our public-proof-availability layer. The original architecture diagram over-claimed DA; this spec drops it.
- Multi-aggregator decentralization, payment/quota, user accounts/auth. (Contract keeps an aggregator allowlist hook for later, but Phase 1 runs a single aggregator.)
- Production-grade key management. Phase 1 returns the per-capture decryption key to the client once and never persists it.

---

## 2. Key Decisions (and what changed from `Idea.md`)

| # | Original problem | Decision |
|---|---|---|
| D1 | **Three disagreeing Merkle implementations** (custom contract verify, OZ in the test, hand-rolled `merkle.ts`). Inclusion proofs would not verify. | **Standardize on OpenZeppelin on both sides.** Solidity uses `MerkleProof.sol`; JS uses `@openzeppelin/merkle-tree` `StandardMerkleTree`. They are designed to match and are second-preimage resistant (double-hashed leaves). Delete the hand-rolled tree. |
| D2 | `compute.ts` was a fictional REST endpoint. | Real `@0glabs/0g-serving-broker` flow with TEE `processResponse` verification; local-heuristic fallback. |
| D3 | `verify/check` read a non-existent `proofs_json` column; proofs were computed then discarded. | Persist the serialized OZ tree per batch (`tree_json`); regenerate any proof on demand. Add public proof endpoint. |
| D4 | Services hard-bound to 0G testnet; no offline path. | `StorageAdapter` and `SnifferProvider` interfaces with local + 0G implementations, chosen by config. Chain is selected by RPC/config (same contract + ABI). |
| D5 | Leaf logic duplicated across three places → drift. | One shared **`@truecap/core`** package: the single source of truth for hashing, canonical metadata, and leaf/tree construction. Imported by backend, web, and contract tests. |
| D6 | `metadataHash` used `JSON.stringify(obj, Object.keys(obj).sort())`. The array form of the replacer is an **allowlist of property names**, so nested keys (e.g. `sniffer.scores.*`) would be silently dropped → non-deterministic / lossy hashing. | `@truecap/core` provides `canonicalJSONStringify()` that **recursively** sorts keys. Metadata hash = `sha256(canonicalJSONStringify(meta))`. |
| D7 | `verifyInclusion` accepted a caller-supplied `leaf` (an internal node could be passed as a leaf). | Contract takes `(contentHash, metadataHash, proof)` and **derives** the leaf itself the canonical OZ way, closing the second-preimage gap end-to-end. |
| D8 | `@noble/hashes` import paths (`/sha2`, `/sha3`) vary by version. | Pin `@noble/hashes` and centralize all hashing in `@truecap/core` so paths are defined in exactly one place. |

---

## 3. Architecture

```
                  ┌──────────────── @truecap/core ────────────────┐
                  │  sha256 · canonicalJSON · metadataHash         │
                  │  computeLeaf · buildTree (OZ) · shared types   │  (shared, TDD)
                  └───────────────────────────────────────────────┘
                       ▲                  ▲                    ▲
   web/ (Next.js)      │      backend/ (Express)               │   contracts/ (Hardhat)
   ┌───────────────┐   │   ┌──────────────────────────────┐    │   ┌──────────────────┐
   │ Capture UI    │ notarize ─▶ POST /api/notarize        │    └── │ TrueCapAnchor.sol│
   │ Verify UI     │ ◀ receipt ─│  hash→sniff→encrypt→store │        │  anchorBatch()   │
   │ (on-chain     │   │        │  →computeLeaf→DB(pending) │        │  verifyInclusion │
   │  re-check)    │   │        └───────────┬───────────────┘        └────────▲─────────┘
   └──────┬────────┘   │                    │ batch worker (30s / max N)       │
          │            │                    ▼                                  │ anchor root
          │ read-only  │     StorageAdapter      SnifferProvider     Chain ────┘
          │ verifyIn-  │  ┌────────┴───────┐  ┌───────┴────────┐  ┌────┴─────┐
          │ clusion    │  │ LocalFsStorage │  │ LocalHeuristic │  │ Hardhat  │ (31337)
          └────────────┼─▶│ OgStorage      │  │ OgComputeSniff │  │ 0G test  │ (16601)
        (public RPC)   │  └────────────────┘  └────────────────┘  └──────────┘
```

### Data flow (happy path)
1. **Capture (web client):** read file → `contentHash = sha256(bytes)`, compute perceptual hash for images. Send file + metadata to the API. (Client hash is advisory; the server recomputes authoritatively.)
2. **Notarize (`POST /api/notarize`):** server recomputes `contentHash`; runs the sniffer; encrypts the blob (XChaCha20-Poly1305, random key); stores ciphertext via `StorageAdapter` (optional, see §6.5); builds the canonical metadata object → `metadataHash`; `leaf = computeLeaf(contentHash, metadataHash)`; inserts a `pending` capture row; returns receipt `id`, hashes, tier, sniffer result, and the one-time `decryptionKey`.
3. **Batch worker (every `BATCH_INTERVAL_MS`, up to `BATCH_MAX_SIZE`):** pull `pending` captures → build OZ `StandardMerkleTree` over `[contentHash, metadataHash]` pairs → upload a **manifest** (root + all leaves + indices) via `StorageAdapter` → call `anchorBatch(root, leafCount, manifestUri)` → persist the batch row (incl. serialized `tree_json`) and back-fill each capture's `batch_id`, `merkle_index`, `tx_hash`.
4. **Verify (`GET /api/verify/:id`):** return receipt status. Once anchored, include `batchId`, `merkleRoot`, `txHash`, `anchoredAt`, and a Merkle `proof` (regenerated from `tree_json`).
5. **Trustless re-check:** the web Verify page (or anyone) calls `verifyInclusion(batchId, contentHash, metadataHash, proof)` as a **read-only** call against a public RPC and confirms `ok == true` and the timestamp — no trust in the backend required.

---

## 4. Shared package: `@truecap/core`

The single source of truth. Pure, dependency-light, 100% unit-tested. No Node-only or browser-only APIs in its public surface (works in both).

```ts
// hashing
export function sha256Hex(bytes: Uint8Array): `0x${string}`;       // 0x + 64 hex
export function canonicalJSONStringify(value: unknown): string;     // recursively key-sorted
export function metadataHash(meta: CaptureMetadata): `0x${string}`; // sha256(canonicalJSONStringify)

// leaf + tree (OpenZeppelin, must match TrueCapAnchor.sol)
export function computeLeaf(contentHash: Hex, metadataHash: Hex): Hex; // OZ StandardMerkleTree leafHash
export function buildTree(leaves: Array<[Hex, Hex]>): {              // values are [contentHash, metadataHash]
  root: Hex;
  proofFor(index: number): Hex[];
  dump(): unknown;            // serialize for persistence
};
export function loadTree(dump: unknown): { root: Hex; proofFor(index: number): Hex[] };

export type TrustTier = "native" | "imported" | "recapture";
export type CaptureKind = "image" | "audio" | "text" | "video";
export interface CaptureMetadata { /* see §6.3 */ }
export interface SnifferResult   { /* see §6.4 */ }
```

**Leaf/tree contract (must hold):**
- `leaves` are 2-tuples `[contentHash, metadataHash]` with encoding `["bytes32","bytes32"]`.
- `computeLeaf` == `StandardMerkleTree.of(...).leafHash([contentHash, metadataHash])` == `keccak256(bytes.concat(keccak256(abi.encode(contentHash, metadataHash))))`.
- Internal nodes use OZ sorted-pair hashing, matching `MerkleProof.verify`.
- **Cross-language property test (critical):** for random leaf sets, a JS-generated proof must verify in Solidity `TrueCapAnchor.verifyInclusion`. This is the regression test for the original bug.

---

## 5. Smart contract: `TrueCapAnchor.sol`

Solidity `^0.8.24`, OpenZeppelin contracts. Minimal on-chain footprint: only roots + accounting, never per-item fingerprints.

```solidity
struct Batch {
    bytes32 merkleRoot;
    uint64  timestamp;   // block.timestamp
    uint32  leafCount;
    address submitter;
    string  storageUri;  // manifest pointer (local:// or 0g://)
}
mapping(uint256 => Batch) public batches;
uint256 public nextBatchId;
mapping(address => bool) public aggregators;
address public owner;

event BatchAnchored(uint256 indexed batchId, bytes32 indexed merkleRoot, uint64 timestamp,
                    uint32 leafCount, address indexed submitter, string storageUri);
event AggregatorUpdated(address indexed aggregator, bool authorized);
event OwnershipTransferred(address indexed from, address indexed to);

function anchorBatch(bytes32 merkleRoot, uint32 leafCount, string calldata storageUri)
    external onlyAggregator returns (uint256 batchId);     // reverts on zero root / zero count

function verifyInclusion(uint256 batchId, bytes32 contentHash, bytes32 metadataHash, bytes32[] calldata proof)
    external view returns (bool ok, uint64 ts);            // derives leaf, MerkleProof.verify

function setAggregator(address a, bool authorized) external onlyOwner;
function transferOwnership(address newOwner) external onlyOwner;  // zero-addr guarded
```

- `verifyInclusion` derives `leaf = keccak256(bytes.concat(keccak256(abi.encode(contentHash, metadataHash))))` then `MerkleProof.verify(proof, root, leaf)` (D7).
- No external calls / no value transfer in `anchorBatch` → no reentrancy surface.
- **Deploy script** writes the deployed address to a file the backend reads (`contracts/deployments/<network>.json`), so local + testnet wiring is automatic.

### Contract tests (Hardhat + chai)
- anchors a batch; emits `BatchAnchored` with correct fields.
- `verifyInclusion` returns `(true, ts)` for an included leaf (proof from `@truecap/core`) and `(false, ts)` for a non-member.
- reverts: zero root, zero leafCount, non-aggregator caller, non-owner admin calls.
- owner can add/remove aggregators and transfer ownership.

---

## 6. Backend (`backend/`)

Node 20, Express, TypeScript (ESM), `better-sqlite3`, `vitest`. Adapters selected by config.

### 6.1 Adapter interfaces
```ts
export interface StorageAdapter {
  put(data: Uint8Array, name: string): Promise<string>;   // returns a URI
  get(uri: string): Promise<Uint8Array>;
}
export interface SnifferProvider {
  analyze(data: Uint8Array, kind: CaptureKind): Promise<SnifferResult>;
}
```
- **`LocalFsStorage`**: writes to `backend/data/storage/<sha256>`; URI = `local://<sha256>`. `get` reads it back. Deterministic, offline.
- **`OgStorage`**: `@0glabs/0g-ts-sdk` `Indexer.upload(ZgFile, evmRpc, signer)`; URI = `0g://<rootHash>`. `get` via `indexer.download(rootHash, tmp, true)`.
- **`LocalHeuristicSniffer`**: see §6.4.
- **`OgComputeSniffer`**: see §6.4.
- A factory reads config and returns the right pair. `OG_ENABLED=false` ⇒ local pair (default).

### 6.2 Chain service
- One ABI, `ethers v6`. RPC + contract address from config; contract address loaded from `contracts/deployments/<network>.json` (or env override).
- `anchorBatchOnChain(root, leafCount, manifestUri)` → sends tx, parses `BatchAnchored`, returns `{ batchId, txHash, blockNumber, blockTs }`.
- `getBatch(batchId)` and a read-only `verifyInclusion(...)` passthrough for the trustless check.

### 6.3 Routes
- `POST /api/notarize` (multipart: `file` + `meta` JSON). Validates `meta` with zod:
  ```
  kind: "image"|"audio"|"text"|"video"
  source: "native"|"imported" (default "imported")
  capturedAt?: number
  perceptualHash?: string
  deviceAttestation?: string   // reserved for Phase 2
  ```
  Pipeline = recompute `contentHash` → `sniffer.analyze` → `tier = tierFrom(sniffer, source)` → encrypt → (optional) `storage.put(ciphertext)` → build canonical metadata → `metadataHash` → `computeLeaf` → insert `pending` row → respond `{ id, contentHash, metadataHash, leaf, tier, sniffer, decryptionKey, storageUri?, status:"pending_anchor", pollUrl }`.
  - Canonical metadata object (the **exact** preimage of `metadataHash`): `{ kind, source, tier, capturedAt, perceptualHash|null, storageUri|null, sniffer: { verdict, scores, modelId, attested } }`, serialized via `canonicalJSONStringify`. Here `perceptualHash` is the **client-supplied** `meta.perceptualHash` (advisory); the sniffer's own internal pHash is a transient signal and is intentionally excluded from the hash preimage to keep it deterministic.
- `GET /api/verify/:id` → receipt; when anchored, includes `proof` (from `tree_json`), `merkleRoot`, `batchId`, `merkleIndex`, `txHash`, `anchoredAt`, `storageUri`.
- `POST /api/verify/check` → `{ id, contentHash }`: recompute inclusion. Belt-and-suspenders: regenerate proof from `tree_json`, call read-only `verifyInclusion(batchId, contentHash, metadataHash, proof)`, return `{ ok, anchoredAt, txHash, tier, reason? }`. Returns `pending`/`not_found`/`hash_mismatch` reasons.
- `POST /api/sniffer` (multipart `file` + `kind`) → run sniffer only (debug/demo).
- `GET /health`.

### 6.4 Sniffer
`SnifferResult`:
```ts
{ verdict: "clean"|"suspicious"|"fake";
  scores: { diffusion: number; voiceClone: number; screenRecapture: number; textEdit: number }; // 0..1
  signals: Record<string, number|string>;  // explainable features that fed the verdict
  modelId: string;
  attested: boolean;          // true only when 0G Compute TEE-verified
  attestation?: string; }
```
- **`LocalHeuristicSniffer`** (images via `sharp`): Shannon entropy of the luma channel; **ELA** (re-encode JPEG at fixed quality, measure mean residual → high uniform residue suggests recompression/edits); perceptual-hash; EXIF presence/struct; dimension/aspect anomalies; for non-images, conservative metadata-only signals. Maps signals → scores → verdict with documented thresholds. Fully deterministic and offline. `attested=false`.
- **`OgComputeSniffer`**: computes the **same local signals**, packages them into a structured prompt, and asks a 0G Compute text model to return a strict JSON verdict + reasoning. Flow (`@0glabs/0g-serving-broker@0.6.2`): `createZGComputeNetworkBroker(wallet)` → ensure ledger (`addLedger` if missing) → `acknowledgeProviderSigner(provider)` (once) → ensure per-provider funds (`transferFund`) → `getServiceMetadata` → `getRequestHeaders(provider, prompt)` → OpenAI-compatible `chat.completions.create` → `processResponse(provider, id, content)` for TEE verification → parse JSON. On `processResponse===true`, `attested=true`. Provider/model from config (default Qwen 2.5 7B). On any failure it **falls back** to the local verdict and sets `attested=false` (never blocks notarization).
- `tierFrom(sniffer, source)`: `scores.screenRecapture > 0.6 || verdict === "fake"` ⇒ `"recapture"`; else echo `source`.

### 6.5 Blob storage policy
Per-capture ciphertext storage is **optional** (`STORE_BLOB`, default `true` locally). The batch manifest is **always** stored (it is the public-proof layer). Rationale: on testnet each upload costs gas; verification needs only hashes + manifest, not the blob. The blob exists solely for later original-content retrieval.

### 6.6 Database (SQLite) — corrected schema
```sql
CREATE TABLE captures (
  id TEXT PRIMARY KEY, content_hash TEXT NOT NULL, perceptual_hash TEXT,
  metadata_hash TEXT NOT NULL, leaf TEXT NOT NULL, storage_uri TEXT,
  kind TEXT NOT NULL, trust_tier TEXT NOT NULL, sniffer_result TEXT,
  created_at INTEGER NOT NULL, batch_id INTEGER, merkle_index INTEGER, tx_hash TEXT
);
CREATE TABLE batches (
  batch_id INTEGER PRIMARY KEY, merkle_root TEXT NOT NULL, tx_hash TEXT NOT NULL,
  block_number INTEGER NOT NULL, block_ts INTEGER NOT NULL, leaf_count INTEGER NOT NULL,
  storage_uri TEXT NOT NULL, tree_json TEXT NOT NULL,   -- D3: serialized OZ tree for proof regen
  anchored_at INTEGER NOT NULL
);
CREATE INDEX idx_captures_batch ON captures(batch_id);
CREATE INDEX idx_captures_hash  ON captures(content_hash);
```

### 6.7 Batch worker
`setInterval` every `BATCH_INTERVAL_MS`; pulls up to `BATCH_MAX_SIZE` `pending` rows ordered by `created_at`; builds tree; uploads manifest; anchors; persists batch (+`tree_json`) and back-fills captures in one SQLite transaction; structured logging; errors are caught and retried next tick (rows stay `pending`).

---

## 7. Web (`web/`)

Next.js 14 (App Router) + Tailwind. Routes:
- `/capture` — drag/drop or file picker → client `sha256` + perceptual hash → `POST /api/notarize` → show receipt id, tier, sniffer verdict, and the one-time decryption key (with a clear "save this, we don't keep it" warning).
- `/verify/[id]` — fetch receipt; show status, hashes, sniffer, batch/tx; when anchored, a **"Verify on-chain"** button that uses `ethers` + a **public read-only RPC** to call `verifyInclusion` directly and display the independent result + anchored timestamp. This is the trust-minimized path.
- `/` — explainer + links.
- `web/lib/`: `hash.ts` (re-exports `@truecap/core` browser-safe helpers + canvas perceptual hash), `api.ts` (typed client), `chain.ts` (read-only contract for client-side verify).

---

## 8. Configuration

`backend/.env` (all have working local defaults; nothing required for local-first):
```
OG_ENABLED=false                 # false ⇒ local Hardhat + LocalFsStorage + LocalHeuristicSniffer
RPC_URL=http://127.0.0.1:8545    # 0G: https://evmrpc-testnet.0g.ai
CHAIN_ID=31337                   # 0G: 16601
ANCHOR_PRIVATE_KEY=0x...         # local: a Hardhat dev key; 0G: a funded key
TRUECAP_CONTRACT_ADDRESS=        # optional override; else read from deployments/<network>.json
OG_STORAGE_INDEXER=https://indexer-storage-testnet-turbo.0g.ai
STORE_BLOB=true
# 0G Compute (only when OG_ENABLED=true and using OgComputeSniffer)
COMPUTE_ENABLED=false
COMPUTE_PROVIDER=0xa48f01287233509FD694a22Bf840225062E67836   # Qwen 2.5 7B
COMPUTE_MODEL=qwen2.5-7b-instruct
# Batching / server
BATCH_INTERVAL_MS=30000
BATCH_MAX_SIZE=512
PORT=8080
DATABASE_URL=file:./data/truecap.db
```
`web/.env`: `NEXT_PUBLIC_API`, `NEXT_PUBLIC_RPC_URL`, `NEXT_PUBLIC_CONTRACT_ADDRESS`.

---

## 9. Testing strategy (TDD)

- **`@truecap/core`:** unit tests for `canonicalJSONStringify` (nested ordering), `sha256Hex`, `metadataHash` determinism, `computeLeaf`/`buildTree`/`loadTree`. **Cross-impl property test** that JS proofs verify in Solidity.
- **contracts:** Hardhat tests in §5.
- **backend:** sniffer heuristic units (known fixtures → expected score ranges/verdicts); `LocalFsStorage` round-trip; zod validation; **integration test**: spin a local Hardhat node, deploy, `notarize` N files, run one worker tick, assert each becomes `anchored` and `verifyInclusion` returns true on-chain.
- **web:** `lib` unit tests + a verify-page smoke test (mocked API + read-only contract).
- A root script (`pnpm test`) runs all workspaces.

---

## 10. Runbook (acceptance)

**Local (no credentials):**
```
pnpm install
pnpm --filter contracts hardhat:node        # terminal A: local chain
pnpm --filter contracts deploy:local        # writes deployments/localhost.json
pnpm --filter backend dev                    # terminal B: API + worker
pnpm --filter web dev                        # terminal C: UI on :3000
```
Acceptance: upload a file at `/capture`; within ~30s `/verify/:id` shows `anchored`; "Verify on-chain" returns `ok=true`. `pnpm test` green across workspaces.

**0G testnet:** set `OG_ENABLED=true`, fund `ANCHOR_PRIVATE_KEY`, `deploy:testnet`; optionally `COMPUTE_ENABLED=true` (ledger funded ≥3 OG) → sniffer verdicts become `attested=true`.

---

## 11. Risks & mitigations
- **0G SDK churn / native builds** (`better-sqlite3`, `sharp`, 0G SDKs): pin versions; local-first path avoids 0G SDKs entirely so the system is always runnable.
- **0G Compute funding/latency:** sniffer always falls back to local heuristics; notarization never blocks on Compute.
- **Testnet gas for per-capture blob uploads:** `STORE_BLOB` toggle; manifest-only is sufficient for verification.
- **pHash is weak (avg-hash):** acceptable for Phase 1 as an advisory signal, not a security boundary; the SHA-256 content hash is the integrity anchor.

---

## 12. Out of scope / Phase 2
MV3 extension (native capture + device attestation → `native` tier), multi-aggregator, payments/quota, accounts, richer media models on 0G Compute.

---

## 13. Addendum — reconciled 0G config (2026-06-20)

After the spec was approved, the user supplied a `.env` template with 0G values **confirmed live
2026-06-17**. These supersede the assumptions in §5/§6/§8 above where they differ. The architecture
is unchanged; only concrete 0G endpoints/SDKs/env-var names are pinned here.

- **Chain ID is `16602`** for 0G Galileo Testnet (not 16601 as an earlier source suggested). It is a
  config value (`ZEROG_CHAIN_ID`); local-first uses `31337`. *If a future check shows 16601, it is a
  one-line env change — nothing in the code hard-codes it.*
- **Env var names** follow the user's template: `OG_ENABLED`, `LOCAL_RPC_URL`/`LOCAL_CHAIN_ID`,
  `DEPLOYER_PRIVATE_KEY` (deploys + owner/aggregator + anchor signer + storage payer),
  `ZEROG_RPC_URL`/`ZEROG_CHAIN_ID`, `ZEROG_STORAGE_INDEXER_URL`/`ZEROG_STORAGE_RPC_URL`, `STORE_BLOB`,
  `COMPUTE_ENABLED`, `ZEROG_COMPUTE_MODEL`, `ZEROG_COMPUTE_BASE_URL`, `ZEROG_COMPUTE_API_KEY`,
  `COMPUTE_PRIVATE_KEY`, `TEE_PROVIDER_ADDRESS`, `TEE_SIGNER_ADDRESS`, `TRUECAP_CONTRACT_ADDRESS`,
  `PORT`, `DATABASE_URL`, `BATCH_INTERVAL_MS`, `BATCH_MAX_SIZE`, `NEXT_PUBLIC_*`. Canonical list lives
  in `.env.example`. This replaces the illustrative names in §8 (`RPC_URL`, `CHAIN_ID`,
  `ANCHOR_PRIVATE_KEY`, `OG_STORAGE_INDEXER`, `COMPUTE_PROVIDER`).
- **`OgComputeSniffer` uses the Router path as primary** (supersedes the broker-SDK flow in §6.4):
  OpenAI-compatible client pointed at `ZEROG_COMPUTE_BASE_URL` with `ZEROG_COMPUTE_API_KEY`, model
  `ZEROG_COMPUTE_MODEL` (`qwen2.5-omni`). It sends the locally-extracted signals as a structured prompt
  and parses a strict-JSON verdict. **TEE attestation** is verified against `TEE_SIGNER_ADDRESS`
  (ecrecover of the provider's teeSigner signature, provider addressed by `TEE_PROVIDER_ADDRESS`); only
  then is `teeVerified=true`. The optional Direct-SDK path uses `@0gfoundation/0g-compute-ts-sdk` with
  `COMPUTE_PRIVATE_KEY`. Any failure falls back to `LocalHeuristicSniffer` (never blocks notarization).
- **`SnifferResult` gains honest provenance fields**: `provider: "local" | "og-compute-router" |
  "og-compute-sdk"` and `teeVerified: boolean` (the canonical metadata preimage in §6.3 uses
  `{ verdict, scores, modelId, teeVerified }`).
- **Storage SDK package**: use `@0gfoundation/0g-ts-sdk` (the current org; `@0glabs/0g-ts-sdk` is the
  legacy mirror). Exact package + version pinned at install time in the plan.
- **`qwen2.5-omni` is multimodal**; v1 still sends text signals for determinism across models. Passing
  the image directly is a documented later enhancement.
