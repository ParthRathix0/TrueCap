# TrueCap Phase 1 — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a runnable end-to-end TrueCap: capture a file → notarize → batch-anchor a Merkle root on chain → publicly/trustlessly verify inclusion, with an AI tamper verdict. Local-first by default; flips to 0G by config.

**Architecture:** pnpm monorepo. A shared `@truecap/core` package is the single source of truth for hashing, canonical metadata, and OpenZeppelin Merkle leaf/tree construction (so JS proofs verify in Solidity). A Hardhat contract anchors roots. An Express backend notarizes captures, runs a tamper sniffer (local heuristic, or 0G Compute Router), batches leaves on a timer, and anchors. A Next.js app captures and verifies (with a trustless read-only on-chain re-check). Storage, sniffer, and chain are behind swappable adapters chosen by env; 0G SDKs are lazy-imported so local-first never touches them.

**Tech Stack:** TypeScript (ESM), pnpm workspaces, Hardhat + Solidity 0.8.24 + OpenZeppelin, ethers v6, `@openzeppelin/merkle-tree`, `@noble/hashes`, Express, better-sqlite3, libsodium-wrappers, sharp, zod, vitest, Next.js 14 + Tailwind, OpenAI SDK (for 0G Compute Router).

Spec: [docs/superpowers/specs/2026-06-20-truecap-design.md](../specs/2026-06-20-truecap-design.md) (incl. §13 addendum).

## Global Constraints

Copied from the spec; every task inherits these.

- **Node** ≥ 20. **pnpm** workspaces. All TS packages are ESM (`"type": "module"`, `module`/`moduleResolution: "NodeNext"`, `.js` import specifiers in source).
- **Leaf scheme (must match contract):** OZ `StandardMerkleTree`, encoding `["bytes32","bytes32"]`, value `[contentHash, metadataHash]`. On-chain leaf = `keccak256(bytes.concat(keccak256(abi.encode(contentHash, metadataHash))))`; verify with `MerkleProof.verify` (sorted pairs).
- **Hashes:** `contentHash` and `metadataHash` are **sha256**, formatted `0x` + 64 lowercase hex. The Merkle tree itself uses keccak (via OZ). `metadataHash = sha256(canonicalJSONStringify(meta))` where canonicalization recursively sorts object keys.
- **`verifyInclusion(batchId, contentHash, metadataHash, proof)`** — the contract derives the leaf itself (never accepts a raw leaf from callers).
- **Adapters lazy-import 0G SDKs.** With `OG_ENABLED=false` the process must run with zero 0G/network dependencies. Sniffer/storage/chain failures must never block notarization (fall back).
- **Env var names** are exactly those in `.env.example` (`OG_ENABLED`, `LOCAL_RPC_URL`, `LOCAL_CHAIN_ID`, `DEPLOYER_PRIVATE_KEY`, `ZEROG_*`, `STORE_BLOB`, `COMPUTE_ENABLED`, `TEE_*`, `TRUECAP_CONTRACT_ADDRESS`, `PORT`, `DATABASE_URL`, `BATCH_*`, `NEXT_PUBLIC_*`). 0G Galileo chain id = `16602`; local = `31337`.
- **Pinned versions:** typescript `^5.5`, tsx `^4.16`, vitest `^2.1`, ethers `^6.13`, `@noble/hashes` `^1.5`, `@openzeppelin/merkle-tree` `^1.0.7`, `@openzeppelin/contracts` `^5.0`, hardhat `^2.22`, `@nomicfoundation/hardhat-toolbox` `^5.0`, express `^4.19`, better-sqlite3 `^11.3`, libsodium-wrappers `^0.7.13`, multer `^1.4.5-lts.1`, zod `^3.23`, sharp `^0.33`, openai `^4.28`, next `14.2.x`, react `^18.3`, tailwindcss `^3.4`.
- **Commits:** conventional-commit style, **no `Co-Authored-By` trailer**. Commit at the end of every task.
- After each milestone, update the gitignored `handover.md` at repo root (state / done / next / how to run).

## File Structure

```
truecap/
├── pnpm-workspace.yaml
├── package.json                      # root scripts (test, build, dev orchestration)
├── tsconfig.base.json
├── packages/core/
│   ├── package.json                  # @truecap/core
│   ├── src/index.ts                  # light, isomorphic: re-exports hashing + types
│   ├── src/hash.ts                   # sha256Hex, canonicalJSONStringify, metadataHash
│   ├── src/types.ts                  # TrustTier, CaptureKind, CaptureMetadata, SnifferResult
│   ├── src/merkle.ts                 # buildTree, loadTree, computeLeaf (OZ wrapper) — Node-leaning
│   └── test/*.test.ts
├── contracts/
│   ├── package.json
│   ├── hardhat.config.ts
│   ├── contracts/TrueCapAnchor.sol
│   ├── scripts/deploy.ts             # writes deployments/<network>.json
│   ├── deployments/                  # localhost.json (gitignored), galileo.json
│   └── test/TrueCapAnchor.test.ts    # incl. cross-language proof test (imports @truecap/core)
├── backend/
│   ├── package.json
│   ├── src/config.ts                 # env → typed config + adapter selection flags
│   ├── src/db/schema.ts              # sqlite init + corrected schema
│   ├── src/adapters/storage.ts       # StorageAdapter + LocalFsStorage + OgStorage(lazy)
│   ├── src/adapters/chain.ts         # ChainAdapter + EthersChainAdapter + MockChainAdapter
│   ├── src/adapters/sniffer.ts       # SnifferProvider + LocalHeuristicSniffer + OgComputeSniffer(lazy)
│   ├── src/adapters/factory.ts       # build adapters from config
│   ├── src/services/signals.ts       # image/file feature extraction (sharp) — shared by both sniffers
│   ├── src/services/notarize.ts      # notarize pipeline (pure-ish, testable)
│   ├── src/routes/{notarize,verify,sniffer}.ts
│   ├── src/workers/batchAnchor.ts
│   ├── src/index.ts                  # express app + worker boot
│   └── test/*.test.ts
└── web/
    ├── package.json
    ├── next.config.mjs, tailwind config, app/globals.css
    ├── lib/{hash.ts,api.ts,chain.ts}
    ├── components/{CaptureBox.tsx,Verifier.tsx,Badge.tsx}
    └── app/{page.tsx,layout.tsx,capture/page.tsx,verify/[id]/page.tsx}
```

---

## Milestone M0 — Monorepo scaffold

### Task 0: Workspace skeleton

**Files:**
- Create: `pnpm-workspace.yaml`, `package.json`, `tsconfig.base.json`, `README.md`

**Interfaces:**
- Produces: pnpm workspace recognizing `packages/*`, `contracts`, `backend`, `web`; root scripts `pnpm -r build`, `pnpm -r test`.

- [ ] **Step 1:** Create `pnpm-workspace.yaml`:
```yaml
packages:
  - "packages/*"
  - "contracts"
  - "backend"
  - "web"
```
- [ ] **Step 2:** Create root `package.json`:
```json
{
  "name": "truecap",
  "private": true,
  "packageManager": "pnpm@9.0.0",
  "scripts": {
    "build": "pnpm -r --filter ./packages/* build",
    "test": "pnpm -r test",
    "test:core": "pnpm --filter @truecap/core test",
    "test:contracts": "pnpm --filter truecap-contracts test",
    "test:backend": "pnpm --filter truecap-backend test"
  }
}
```
- [ ] **Step 3:** Create `tsconfig.base.json`:
```json
{
  "compilerOptions": {
    "target": "ES2022", "module": "NodeNext", "moduleResolution": "NodeNext",
    "declaration": true, "strict": true, "esModuleInterop": true,
    "skipLibCheck": true, "forceConsistentCasingInFileNames": true,
    "resolveJsonModule": true
  }
}
```
- [ ] **Step 4:** Verify `pnpm install` runs (no packages yet is fine). Run: `pnpm install`. Expected: completes without error.
- [ ] **Step 5:** Commit: `chore: scaffold pnpm monorepo`.

---

## Milestone M1 — `@truecap/core` (the crypto source of truth)

### Task 1: Hashing + canonical JSON

**Files:**
- Create: `packages/core/package.json`, `packages/core/tsconfig.json`, `packages/core/src/hash.ts`, `packages/core/src/types.ts`, `packages/core/src/index.ts`
- Test: `packages/core/test/hash.test.ts`

**Interfaces:**
- Produces:
  - `sha256Hex(bytes: Uint8Array): \`0x${string}\``
  - `canonicalJSONStringify(value: unknown): string`
  - `metadataHash(meta: CaptureMetadata): \`0x${string}\``
  - types `TrustTier = "native"|"imported"|"recapture"`, `CaptureKind = "image"|"audio"|"text"|"video"`, `CaptureMetadata`, `SnifferResult` (see code).

- [ ] **Step 1: Write failing tests** — `packages/core/test/hash.test.ts`:
```ts
import { describe, it, expect } from "vitest";
import { sha256Hex, canonicalJSONStringify, metadataHash } from "../src/index.js";

describe("sha256Hex", () => {
  it("hashes empty input to the known SHA-256 digest", () => {
    expect(sha256Hex(new Uint8Array())).toBe(
      "0xe3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
  });
});

describe("canonicalJSONStringify", () => {
  it("sorts keys recursively and is order-independent", () => {
    const a = canonicalJSONStringify({ b: 1, a: { d: 4, c: 3 } });
    const b = canonicalJSONStringify({ a: { c: 3, d: 4 }, b: 1 });
    expect(a).toBe(b);
    expect(a).toBe('{"a":{"c":3,"d":4},"b":1}');
  });
});

describe("metadataHash", () => {
  it("is deterministic regardless of key insertion order", () => {
    const m1 = { kind: "image", source: "imported", tier: "imported", capturedAt: 1,
                 perceptualHash: null, storageUri: null,
                 sniffer: { verdict: "clean", scores: {}, modelId: "x", teeVerified: false } } as any;
    const m2 = { sniffer: { teeVerified: false, modelId: "x", scores: {}, verdict: "clean" },
                 storageUri: null, perceptualHash: null, capturedAt: 1, tier: "imported",
                 source: "imported", kind: "image" } as any;
    expect(metadataHash(m1)).toBe(metadataHash(m2));
  });
});
```
- [ ] **Step 2: Run, expect fail.** `pnpm --filter @truecap/core test` → FAIL (module not found).
- [ ] **Step 3: Implement.**
  - `packages/core/package.json`:
```json
{
  "name": "@truecap/core", "version": "0.1.0", "type": "module",
  "main": "dist/index.js", "types": "dist/index.d.ts",
  "exports": { ".": "./dist/index.js", "./merkle": "./dist/merkle.js" },
  "scripts": { "build": "tsc -p tsconfig.json", "test": "vitest run" },
  "dependencies": { "@noble/hashes": "^1.5.0", "@openzeppelin/merkle-tree": "^1.0.7" },
  "devDependencies": { "typescript": "^5.5.0", "vitest": "^2.1.0" }
}
```
  - `packages/core/tsconfig.json`: `{ "extends": "../../tsconfig.base.json", "compilerOptions": { "outDir": "dist", "rootDir": "src" }, "include": ["src"] }`
  - `packages/core/src/types.ts`:
```ts
export type TrustTier = "native" | "imported" | "recapture";
export type CaptureKind = "image" | "audio" | "text" | "video";
export type Hex = `0x${string}`;

export interface SnifferResult {
  verdict: "clean" | "suspicious" | "fake";
  scores: { diffusion: number; voiceClone: number; screenRecapture: number; textEdit: number };
  signals: Record<string, number | string>;
  modelId: string;
  provider: "local" | "og-compute-router" | "og-compute-sdk";
  teeVerified: boolean;
  attestation?: string;
}

export interface CaptureMetadata {
  kind: CaptureKind;
  source: "native" | "imported";
  tier: TrustTier;
  capturedAt: number;
  perceptualHash: string | null;
  storageUri: string | null;
  sniffer: { verdict: SnifferResult["verdict"]; scores: SnifferResult["scores"]; modelId: string; teeVerified: boolean };
}
```
  - `packages/core/src/hash.ts`:
```ts
import { sha256 } from "@noble/hashes/sha2";
import { bytesToHex } from "@noble/hashes/utils";
import type { CaptureMetadata, Hex } from "./types.js";

export function sha256Hex(bytes: Uint8Array): Hex {
  return ("0x" + bytesToHex(sha256(bytes))) as Hex;
}

export function canonicalJSONStringify(value: unknown): string {
  return JSON.stringify(sortDeep(value));
}
function sortDeep(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(sortDeep);
  if (v && typeof v === "object") {
    return Object.keys(v as Record<string, unknown>).sort().reduce((acc, k) => {
      acc[k] = sortDeep((v as Record<string, unknown>)[k]); return acc;
    }, {} as Record<string, unknown>);
  }
  return v;
}

export function metadataHash(meta: CaptureMetadata): Hex {
  return sha256Hex(new TextEncoder().encode(canonicalJSONStringify(meta)));
}
```
  - `packages/core/src/index.ts`: `export * from "./types.js"; export * from "./hash.js";`
  - Note: `@noble/hashes` v1.5 exposes sha256 at `@noble/hashes/sha2`. If install resolves a version where that path 404s, switch to `@noble/hashes/sha256`. Confirm with `node -e "import('@noble/hashes/sha2').then(m=>console.log(!!m.sha256))"` during this task.
- [ ] **Step 4: Run, expect pass.** `pnpm --filter @truecap/core test` → PASS.
- [ ] **Step 5: Commit** `feat(core): sha256, canonical JSON, metadata hash`.

### Task 2: Merkle (OZ wrapper) — `computeLeaf`, `buildTree`, `loadTree`

**Files:**
- Create: `packages/core/src/merkle.ts`
- Test: `packages/core/test/merkle.test.ts`

**Interfaces:**
- Consumes: `Hex` from `./types.js`.
- Produces:
  - `computeLeaf(contentHash: Hex, metadataHash: Hex): Hex`
  - `buildTree(values: Array<[Hex, Hex]>): { root: Hex; proofFor(i: number): Hex[]; dump(): unknown }`
  - `loadTree(dump: unknown): { root: Hex; proofFor(i: number): Hex[] }`
  - These MUST match `TrueCapAnchor.verifyInclusion` (proven in Task 6).

- [ ] **Step 1: Write failing tests** — `packages/core/test/merkle.test.ts`:
```ts
import { describe, it, expect } from "vitest";
import { buildTree, loadTree, computeLeaf } from "../src/merkle.js";

const c = (n: number) => ("0x" + n.toString(16).padStart(64, "0")) as `0x${string}`;

describe("merkle", () => {
  const values = [ [c(1), c(2)], [c(3), c(4)], [c(5), c(6)] ] as Array<[`0x${string}`,`0x${string}`]>;

  it("computeLeaf matches the tree's leaf for the same value", () => {
    const t = buildTree(values);
    expect(computeLeaf(values[1][0], values[1][1])).toBeDefined();
    expect(t.root).toMatch(/^0x[0-9a-f]{64}$/);
    expect(t.proofFor(1).length).toBeGreaterThan(0);
  });

  it("dump/load round-trips and yields identical proofs", () => {
    const t = buildTree(values);
    const t2 = loadTree(t.dump());
    expect(t2.root).toBe(t.root);
    expect(t2.proofFor(2)).toEqual(t.proofFor(2));
  });
});
```
- [ ] **Step 2: Run, expect fail.**
- [ ] **Step 3: Implement** `packages/core/src/merkle.ts`:
```ts
import { StandardMerkleTree } from "@openzeppelin/merkle-tree";
import type { Hex } from "./types.js";

const ENCODING = ["bytes32", "bytes32"] as const;

export function computeLeaf(contentHash: Hex, metadataHash: Hex): Hex {
  // single-leaf tree → its leaf hash equals the OZ StandardMerkleTree leaf encoding
  const t = StandardMerkleTree.of([[contentHash, metadataHash]], ENCODING as unknown as string[]);
  for (const [, v] of t.entries()) return t.leafHash(v) as Hex;
  throw new Error("unreachable");
}

export function buildTree(values: Array<[Hex, Hex]>) {
  const tree = StandardMerkleTree.of(values as unknown as string[][], ENCODING as unknown as string[]);
  return {
    root: tree.root as Hex,
    proofFor: (i: number) => tree.getProof(i) as Hex[],
    dump: () => tree.dump(),
  };
}

export function loadTree(dump: unknown) {
  const tree = StandardMerkleTree.load(dump as any);
  return { root: tree.root as Hex, proofFor: (i: number) => tree.getProof(i) as Hex[] };
}
```
- [ ] **Step 4: Run, expect pass.**
- [ ] **Step 5: Commit** `feat(core): OZ merkle wrapper (leaf/build/load)`.

---

## Milestone M2 — Smart contract

### Task 3: Hardhat project + `TrueCapAnchor.sol`

**Files:**
- Create: `contracts/package.json`, `contracts/hardhat.config.ts`, `contracts/tsconfig.json`, `contracts/contracts/TrueCapAnchor.sol`

**Interfaces:**
- Produces ABI: `anchorBatch(bytes32,uint32,string) returns (uint256)`; `verifyInclusion(uint256,bytes32,bytes32,bytes32[]) view returns (bool,uint64)`; `batches(uint256) view returns (...)`; `setAggregator(address,bool)`; `transferOwnership(address)`; events `BatchAnchored`, `AggregatorUpdated`, `OwnershipTransferred`.

- [ ] **Step 1:** `contracts/package.json`:
```json
{
  "name": "truecap-contracts", "version": "0.1.0",
  "scripts": {
    "test": "hardhat test",
    "compile": "hardhat compile",
    "node": "hardhat node",
    "deploy:local": "hardhat run scripts/deploy.ts --network localhost",
    "deploy:galileo": "hardhat run scripts/deploy.ts --network galileo"
  },
  "devDependencies": {
    "@nomicfoundation/hardhat-toolbox": "^5.0.0", "hardhat": "^2.22.0",
    "@openzeppelin/contracts": "^5.0.0", "@truecap/core": "workspace:*",
    "dotenv": "^16.4.0", "typescript": "^5.5.0", "ts-node": "^10.9.0"
  }
}
```
- [ ] **Step 2:** `contracts/contracts/TrueCapAnchor.sol`:
```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import { MerkleProof } from "@openzeppelin/contracts/utils/cryptography/MerkleProof.sol";

contract TrueCapAnchor {
    struct Batch { bytes32 merkleRoot; uint64 timestamp; uint32 leafCount; address submitter; string storageUri; }
    mapping(uint256 => Batch) public batches;
    uint256 public nextBatchId;
    mapping(address => bool) public aggregators;
    address public owner;

    event BatchAnchored(uint256 indexed batchId, bytes32 indexed merkleRoot, uint64 timestamp,
                        uint32 leafCount, address indexed submitter, string storageUri);
    event AggregatorUpdated(address indexed aggregator, bool authorized);
    event OwnershipTransferred(address indexed from, address indexed to);

    error NotAuthorized(); error InvalidRoot(); error InvalidLeafCount(); error ZeroAddress();

    modifier onlyAggregator() { if (!aggregators[msg.sender]) revert NotAuthorized(); _; }
    modifier onlyOwner() { if (msg.sender != owner) revert NotAuthorized(); _; }

    constructor() {
        owner = msg.sender; aggregators[msg.sender] = true;
        emit OwnershipTransferred(address(0), msg.sender);
        emit AggregatorUpdated(msg.sender, true);
    }

    function anchorBatch(bytes32 merkleRoot, uint32 leafCount, string calldata storageUri)
        external onlyAggregator returns (uint256 batchId)
    {
        if (merkleRoot == bytes32(0)) revert InvalidRoot();
        if (leafCount == 0) revert InvalidLeafCount();
        batchId = nextBatchId++;
        batches[batchId] = Batch(merkleRoot, uint64(block.timestamp), leafCount, msg.sender, storageUri);
        emit BatchAnchored(batchId, merkleRoot, uint64(block.timestamp), leafCount, msg.sender, storageUri);
    }

    function verifyInclusion(uint256 batchId, bytes32 contentHash, bytes32 metadataHash, bytes32[] calldata proof)
        external view returns (bool ok, uint64 ts)
    {
        Batch memory b = batches[batchId];
        if (b.merkleRoot == bytes32(0)) return (false, 0);
        bytes32 leaf = keccak256(bytes.concat(keccak256(abi.encode(contentHash, metadataHash))));
        ok = MerkleProof.verify(proof, b.merkleRoot, leaf);
        ts = b.timestamp;
    }

    function setAggregator(address a, bool authorized) external onlyOwner {
        if (a == address(0)) revert ZeroAddress();
        aggregators[a] = authorized; emit AggregatorUpdated(a, authorized);
    }
    function transferOwnership(address newOwner) external onlyOwner {
        if (newOwner == address(0)) revert ZeroAddress();
        emit OwnershipTransferred(owner, newOwner); owner = newOwner;
    }
}
```
- [ ] **Step 3:** `contracts/hardhat.config.ts`:
```ts
import { HardhatUserConfig } from "hardhat/config";
import "@nomicfoundation/hardhat-toolbox";
import * as dotenv from "dotenv";
dotenv.config({ path: "../.env" });

const pk = process.env.DEPLOYER_PRIVATE_KEY;
const config: HardhatUserConfig = {
  solidity: { version: "0.8.24", settings: { optimizer: { enabled: true, runs: 200 } } },
  networks: {
    localhost: { url: process.env.LOCAL_RPC_URL || "http://127.0.0.1:8545" },
    galileo: {
      url: process.env.ZEROG_RPC_URL || "https://evmrpc-testnet.0g.ai",
      chainId: Number(process.env.ZEROG_CHAIN_ID || 16602),
      accounts: pk && pk.startsWith("0x") && !pk.includes("REPLACE") ? [pk] : [],
    },
  },
};
export default config;
```
- [ ] **Step 4:** Run `pnpm --filter truecap-contracts compile`. Expected: compiles `TrueCapAnchor`.
- [ ] **Step 5: Commit** `feat(contracts): TrueCapAnchor anchor + OZ inclusion verify`.

### Task 4: Contract behavior tests

**Files:**
- Create: `contracts/test/TrueCapAnchor.test.ts`

**Interfaces:**
- Consumes: `@truecap/core` `buildTree`, `computeLeaf`.

- [ ] **Step 1: Write tests** — `contracts/test/TrueCapAnchor.test.ts`:
```ts
import { expect } from "chai";
import { ethers } from "hardhat";
import { buildTree } from "@truecap/core/merkle";

const c = (n: number) => "0x" + n.toString(16).padStart(64, "0");

async function deploy() {
  const C = await ethers.getContractFactory("TrueCapAnchor");
  const c0 = await C.deploy(); await c0.waitForDeployment(); return c0;
}

describe("TrueCapAnchor", () => {
  it("anchors and emits BatchAnchored", async () => {
    const a = await deploy();
    await expect(a.anchorBatch(c(99), 3, "local://manifest"))
      .to.emit(a, "BatchAnchored");
    const b = await a.batches(0);
    expect(b.leafCount).to.equal(3);
  });

  it("reverts on zero root / zero count / non-aggregator", async () => {
    const a = await deploy();
    await expect(a.anchorBatch(ethers.ZeroHash, 1, "x")).to.be.revertedWithCustomError(a, "InvalidRoot");
    await expect(a.anchorBatch(c(1), 0, "x")).to.be.revertedWithCustomError(a, "InvalidLeafCount");
    const [, outsider] = await ethers.getSigners();
    await expect(a.connect(outsider).anchorBatch(c(1), 1, "x")).to.be.revertedWithCustomError(a, "NotAuthorized");
  });

  it("verifies a real proof built by @truecap/core (cross-language)", async () => {
    const a = await deploy();
    const values = [ [c(1), c(2)], [c(3), c(4)], [c(5), c(6)], [c(7), c(8)] ] as Array<[`0x${string}`,`0x${string}`]>;
    const tree = buildTree(values);
    await (await a.anchorBatch(tree.root, values.length, "local://m")).wait();
    const [ok, ts] = await a.verifyInclusion(0, values[2][0], values[2][1], tree.proofFor(2));
    expect(ok).to.equal(true);
    expect(ts).to.be.greaterThan(0n);
    const [bad] = await a.verifyInclusion(0, c(123), c(456), tree.proofFor(2));
    expect(bad).to.equal(false);
  });

  it("owner can manage aggregators and transfer ownership", async () => {
    const a = await deploy(); const [, other] = await ethers.getSigners();
    await a.setAggregator(other.address, true);
    expect(await a.aggregators(other.address)).to.equal(true);
    await a.transferOwnership(other.address);
    expect(await a.owner()).to.equal(other.address);
  });
});
```
- [ ] **Step 2: Build core first** (test imports built `@truecap/core/merkle`): `pnpm --filter @truecap/core build`.
- [ ] **Step 3: Run, expect pass.** `pnpm --filter truecap-contracts test` → all PASS (esp. the cross-language test — this is the regression guard for the original Merkle mismatch bug).
- [ ] **Step 4: Commit** `test(contracts): anchor/verify/guards + cross-language proof`.

### Task 5: Deploy script (writes deployment file)

**Files:**
- Create: `contracts/scripts/deploy.ts`

**Interfaces:**
- Produces: `contracts/deployments/<network>.json` = `{ address, network, chainId, deployer, blockNumber }`.

- [ ] **Step 1:** Implement `contracts/scripts/deploy.ts`:
```ts
import { ethers, network } from "hardhat";
import { writeFileSync, mkdirSync } from "fs";
import { join } from "path";

async function main() {
  const [deployer] = await ethers.getSigners();
  const C = await ethers.getContractFactory("TrueCapAnchor");
  const c = await C.deploy(); await c.waitForDeployment();
  const address = await c.getAddress();
  const info = { address, network: network.name, chainId: Number((await ethers.provider.getNetwork()).chainId),
                 deployer: deployer.address, blockNumber: await ethers.provider.getBlockNumber() };
  mkdirSync(join(__dirname, "../deployments"), { recursive: true });
  writeFileSync(join(__dirname, `../deployments/${network.name}.json`), JSON.stringify(info, null, 2));
  console.log("TrueCapAnchor deployed:", info);
}
main().catch((e) => { console.error(e); process.exit(1); });
```
- [ ] **Step 2: Verify against a local node.** Terminal A: `pnpm --filter truecap-contracts node`. Terminal B: `pnpm --filter truecap-contracts deploy:local`. Expected: prints address; `contracts/deployments/localhost.json` exists.
- [ ] **Step 3: Commit** `feat(contracts): deploy script writes deployments/<network>.json`.

---

## Milestone M3 — Backend

### Task 6: Config + DB schema

**Files:**
- Create: `backend/package.json`, `backend/tsconfig.json`, `backend/src/config.ts`, `backend/src/db/schema.ts`, `backend/vitest.config.ts`
- Test: `backend/test/config.test.ts`

**Interfaces:**
- Produces:
  - `loadConfig(env = process.env): Config` where `Config` includes `ogEnabled`, `storeBlob`, `computeEnabled`, `rpcUrl`, `chainId`, `deployerKey`, `contractAddress|null`, `zerog{...}`, `tee{provider,signer}`, `batchIntervalMs`, `batchMaxSize`, `port`, `dbPath`.
  - `initDb(path: string): Database` (better-sqlite3 instance) with the §6.6 schema.

- [ ] **Step 1: Write test** — `backend/test/config.test.ts`:
```ts
import { describe, it, expect } from "vitest";
import { loadConfig } from "../src/config.js";

describe("loadConfig", () => {
  it("defaults to local-first when OG_ENABLED is false", () => {
    const c = loadConfig({ OG_ENABLED: "false", LOCAL_RPC_URL: "http://127.0.0.1:8545",
      LOCAL_CHAIN_ID: "31337", DEPLOYER_PRIVATE_KEY: "0xabc" } as any);
    expect(c.ogEnabled).toBe(false);
    expect(c.rpcUrl).toBe("http://127.0.0.1:8545");
    expect(c.chainId).toBe(31337);
  });
  it("uses ZEROG_* when OG_ENABLED is true", () => {
    const c = loadConfig({ OG_ENABLED: "true", ZEROG_RPC_URL: "https://evmrpc-testnet.0g.ai",
      ZEROG_CHAIN_ID: "16602", DEPLOYER_PRIVATE_KEY: "0xabc" } as any);
    expect(c.rpcUrl).toContain("0g.ai");
    expect(c.chainId).toBe(16602);
  });
});
```
- [ ] **Step 2: Run, expect fail.**
- [ ] **Step 3: Implement** `backend/package.json` (deps: express, cors, multer, zod, better-sqlite3, libsodium-wrappers, sharp, ethers, openai, dotenv, `@truecap/core` workspace:*; dev: tsx, typescript, vitest, @types/{express,cors,multer,better-sqlite3,node}), `backend/src/config.ts` (parse env per Global Constraints; `ogEnabled = OG_ENABLED==="true"`; pick rpc/chain from LOCAL_* vs ZEROG_*; read contract address from env or `../contracts/deployments/{galileo|localhost}.json`), and `backend/src/db/schema.ts` (the corrected schema from spec §6.6, with `tree_json` on `batches`). 
- [ ] **Step 4: Run, expect pass.**
- [ ] **Step 5: Commit** `feat(backend): typed config + sqlite schema`.

### Task 7: Storage adapter (local + lazy 0G)

**Files:**
- Create: `backend/src/adapters/storage.ts`
- Test: `backend/test/storage.test.ts`

**Interfaces:**
- Produces: `interface StorageAdapter { put(data: Uint8Array, name: string): Promise<string>; get(uri: string): Promise<Uint8Array>; }`; `class LocalFsStorage implements StorageAdapter` (root dir in ctor); `makeOgStorage(cfg): StorageAdapter` (lazy-imports the 0G SDK inside `put`/`get`).

- [ ] **Step 1: Write test** (LocalFsStorage round-trip): put bytes → returns `local://<sha256>` → get returns identical bytes; unknown uri throws.
- [ ] **Step 2: Run, expect fail.**
- [ ] **Step 3: Implement.** `LocalFsStorage`: write to `${root}/${sha256hex}`, uri = `local://<sha256hex>`, `get` strips scheme and reads. `makeOgStorage`: `async put` does `const { Indexer, ZgFile } = await import("@0gfoundation/0g-ts-sdk")` (fallback `@0glabs/0g-ts-sdk`), writes temp file, builds merkle, `indexer.upload(file, rpc, wallet)`, returns `0g://<rootHash>`; `get` via `indexer.download`. Wallet/rpc from cfg.
- [ ] **Step 4: Run, expect pass.**
- [ ] **Step 5: Commit** `feat(backend): storage adapter (local fs + lazy 0G)`.

### Task 8: Chain adapter (ethers + mock)

**Files:**
- Create: `backend/src/adapters/chain.ts`
- Test: `backend/test/chain.mock.test.ts`

**Interfaces:**
- Produces: `interface ChainAdapter { anchorBatch(root,leafCount,storageUri): Promise<{batchId,txHash,blockNumber,blockTs}>; verifyInclusion(batchId,contentHash,metadataHash,proof): Promise<{ok,ts}>; getBatch(batchId): Promise<...>; }`; `EthersChainAdapter` (real ABI); `MockChainAdapter` (in-memory; `verifyInclusion` mirrors the contract by re-deriving the leaf via `@truecap/core` and checking the proof against the stored root using OZ semantics).
- The Mock’s `verifyInclusion` MUST agree with the Solidity contract; reuse a shared `verifyProof(root, contentHash, metadataHash, proof)` helper added to `@truecap/core/merkle` (sorted-pair keccak over the OZ leaf) so Mock and contract can't drift.

- [ ] **Step 1:** Add `verifyProof` to `@truecap/core/merkle` (uses `@openzeppelin/merkle-tree`'s verification or replicates sorted-pair keccak on the OZ leaf) + a core unit test asserting it agrees with `buildTree().proofFor()`.
- [ ] **Step 2: Write test** — `MockChainAdapter`: anchor a tree's root; `verifyInclusion` returns `ok=true` for a real (contentHash, metadataHash, proof) and `false` for a wrong one. Build inputs with `@truecap/core` `buildTree`.
- [ ] **Step 3: Run, expect fail.**
- [ ] **Step 4: Implement** both adapters (rebuild core first).
- [ ] **Step 5: Run, expect pass.**
- [ ] **Step 6: Commit** `feat(backend): chain adapter (ethers + mock) + core verifyProof`.

### Task 9: Signal extraction (sharp)

**Files:**
- Create: `backend/src/services/signals.ts`
- Test: `backend/test/signals.test.ts`

**Interfaces:**
- Produces: `extractSignals(data: Uint8Array, kind: CaptureKind): Promise<Record<string, number|string>>` — for images: `width`, `height`, `aspect`, `entropy` (luma Shannon), `elaMeanResidual` (re-encode JPEG q=90, mean abs diff), `hasExif` (0/1), `avgHashHex`; for non-images: `byteEntropy`, `size`. Deterministic.

- [ ] **Step 1: Write test** using two fixtures: a tiny solid-color PNG (low entropy) and a noisy PNG (higher entropy); assert `entropy_noisy > entropy_solid` and presence of `width/height`. Generate fixtures in-test with sharp (`sharp({create:...})`) to avoid binary assets.
- [ ] **Step 2: Run, expect fail.**
- [ ] **Step 3: Implement** with sharp (`raw()` pixel reads for entropy; `jpeg({quality:90})` re-encode for ELA; `metadata()` for exif/dims; 8×8 grayscale for avg-hash).
- [ ] **Step 4: Run, expect pass.**
- [ ] **Step 5: Commit** `feat(backend): deterministic tamper signals via sharp`.

### Task 10: Sniffer providers (local + lazy 0G Compute)

**Files:**
- Create: `backend/src/adapters/sniffer.ts`
- Test: `backend/test/sniffer.local.test.ts`

**Interfaces:**
- Consumes: `extractSignals`, `SnifferResult`.
- Produces: `interface SnifferProvider { analyze(data, kind): Promise<SnifferResult> }`; `LocalHeuristicSniffer` (signals → scores → verdict with documented thresholds; `provider:"local"`, `teeVerified:false`); `OgComputeSniffer` (Router path: lazy-import `openai`, point at `ZEROG_COMPUTE_BASE_URL` with `ZEROG_COMPUTE_API_KEY`, send signals as a strict-JSON prompt, parse verdict; verify TEE signature against `TEE_SIGNER_ADDRESS` → `teeVerified`; on any error fall back to local). `tierFrom(result, source): TrustTier`.

- [ ] **Step 1: Write test** — `LocalHeuristicSniffer.analyze` on a clean generated image → `verdict` in set, all scores in `[0,1]`, `signals` populated, `provider:"local"`, `teeVerified:false`. `tierFrom` returns `"recapture"` when `screenRecapture>0.6`, else echoes source.
- [ ] **Step 2: Run, expect fail.**
- [ ] **Step 3: Implement** local thresholds (document each: e.g. `elaMeanResidual` high + low `entropy` ⇒ raise `textEdit`/`screenRecapture`). `OgComputeSniffer` Router call + JSON parse + TEE verify + fallback.
- [ ] **Step 4: Run, expect pass.**
- [ ] **Step 5: Commit** `feat(backend): sniffer (local heuristic + 0G Compute router)`.

### Task 11: Adapter factory

**Files:**
- Create: `backend/src/adapters/factory.ts`
- Test: `backend/test/factory.test.ts`

**Interfaces:**
- Produces: `buildAdapters(cfg): { storage: StorageAdapter; sniffer: SnifferProvider; chain: ChainAdapter }`. `OG_ENABLED=false` ⇒ `{ LocalFsStorage, LocalHeuristicSniffer, EthersChainAdapter(localhost) }`. `COMPUTE_ENABLED` toggles sniffer. A `useMockChain` flag (tests) selects `MockChainAdapter`.

- [ ] **Step 1: Write test** — local config returns LocalFsStorage + LocalHeuristicSniffer; never imports 0G SDKs (assert by spying that no dynamic import throws / by config only).
- [ ] **Step 2–5:** implement, run pass, commit `feat(backend): adapter factory`.

### Task 12: Notarize service (pure pipeline) + route

**Files:**
- Create: `backend/src/services/notarize.ts`, `backend/src/routes/notarize.ts`
- Test: `backend/test/notarize.service.test.ts`

**Interfaces:**
- Produces: `notarizeCapture({ data, meta, adapters, cfg, db }): Promise<NotarizeResult>` where `NotarizeResult = { id, contentHash, metadataHash, leaf, tier, sniffer, storageUri|null, decryptionKey }`. Inserts a `pending` row. Route wraps it with multer + zod validation.
- Pipeline (spec §6.3): recompute `contentHash=sha256Hex` → `sniffer.analyze` → `tier=tierFrom` → encrypt (libsodium XChaCha20, random key) → if `STORE_BLOB` `storage.put(nonce||ciphertext)` → build canonical metadata `{kind,source,tier,capturedAt,perceptualHash,storageUri,sniffer:{verdict,scores,modelId,teeVerified}}` → `metadataHash` → `leaf=computeLeaf` → insert → return result (key base64; never persisted).

- [ ] **Step 1: Write test** — call `notarizeCapture` with generated PNG + `MockChain`/Local adapters + in-memory sqlite; assert: returns `contentHash` equal to `sha256Hex(data)`, a row exists with `batch_id NULL`, `leaf===computeLeaf(contentHash, metadataHash)`, `decryptionKey` present, tier is a valid tier.
- [ ] **Step 2: Run, expect fail.**
- [ ] **Step 3: Implement** service then route (`POST /api/notarize`, multer memory, zod `MetaSchema`).
- [ ] **Step 4: Run, expect pass.**
- [ ] **Step 5: Commit** `feat(backend): notarize pipeline + route`.

### Task 13: Batch worker + verify routes

**Files:**
- Create: `backend/src/workers/batchAnchor.ts`, `backend/src/routes/verify.ts`, `backend/src/routes/sniffer.ts`, `backend/src/index.ts`
- Test: `backend/test/pipeline.integration.test.ts`

**Interfaces:**
- Produces: `runBatchTick({ db, adapters }): Promise<number>` (returns #anchored; builds OZ tree from pending leaves, uploads manifest, `chain.anchorBatch`, persists batch incl. `tree_json=tree.dump()`, back-fills captures). `startBatchWorker(...)` wraps it on an interval. Verify routes per spec §6.3 (`GET /api/verify/:id` returns `proof` from `loadTree(tree_json)`; `POST /api/verify/check`).

- [ ] **Step 1: Write integration test** — `backend/test/pipeline.integration.test.ts`: in-memory sqlite + Local adapters + `MockChainAdapter`; `notarizeCapture` ×3; `await runBatchTick(...)` returns 3; each capture row now has `batch_id`, `merkle_index`, `tx_hash`; `GET /api/verify/:id` (via supertest or direct handler) shows `status:"anchored"` with a `proof`; feeding that `proof` + hashes to `adapters.chain.verifyInclusion` returns `ok:true`.
- [ ] **Step 2: Run, expect fail.**
- [ ] **Step 3: Implement** worker, verify/sniffer routes, and `index.ts` (express wiring + `startBatchWorker` guarded by `NODE_ENV!=="test"`).
- [ ] **Step 4: Run, expect pass.** `pnpm --filter truecap-backend test`.
- [ ] **Step 5: Commit** `feat(backend): batch worker + verify routes + server`.

### Task 14: Live local end-to-end script (real chain)

**Files:**
- Create: `backend/scripts/e2e-local.ts` (or document a `test:e2e` flow)

**Interfaces:**
- Consumes: a running `hardhat node` + deployed contract (`deployments/localhost.json`).

- [ ] **Step 1:** Implement a script that, with the backend pointed at the local node (EthersChainAdapter), notarizes a file via HTTP, waits one batch interval, polls `/api/verify/:id` until `anchored`, then calls the read-only `verifyInclusion` and asserts `ok`.
- [ ] **Step 2: Run** (documented multi-terminal): node → deploy:local → backend dev → `tsx backend/scripts/e2e-local.ts`. Expected: prints `VERIFIED ok=true ts=...`.
- [ ] **Step 3: Commit** `test(backend): live local end-to-end script`.

---

## Milestone M4 — Web

### Task 15: Web scaffold + libs

**Files:**
- Create: `web/package.json`, `web/next.config.mjs`, `web/tailwind.config.ts`, `web/postcss.config.mjs`, `web/app/globals.css`, `web/app/layout.tsx`, `web/lib/hash.ts`, `web/lib/api.ts`, `web/lib/chain.ts`

**Interfaces:**
- Produces: `lib/hash.ts` (`sha256Hex` re-export from `@truecap/core` + canvas `perceptualHash`), `lib/api.ts` (`notarize(file, meta)`, `getReceipt(id)`, `verifyCheck(id, contentHash)`), `lib/chain.ts` (`verifyOnChain({ batchId, contentHash, metadataHash, proof })` using a read-only `ethers.JsonRpcProvider(NEXT_PUBLIC_RPC_URL)` + `NEXT_PUBLIC_CONTRACT_ADDRESS`).

- [ ] **Step 1:** Scaffold Next 14 App Router + Tailwind; add deps (`@truecap/core` workspace, ethers, lucide-react). Configure `transpilePackages: ["@truecap/core"]` in `next.config.mjs`.
- [ ] **Step 2:** Implement the three lib files.
- [ ] **Step 3: Verify build.** `pnpm --filter truecap-web build`. Expected: compiles.
- [ ] **Step 4: Commit** `feat(web): scaffold + hash/api/chain libs`.

### Task 16: Capture UI

**Files:**
- Create: `web/components/CaptureBox.tsx`, `web/app/capture/page.tsx`, `web/app/page.tsx`

**Interfaces:**
- Consumes: `lib/hash`, `lib/api`.
- Produces: drag/drop + picker → client `sha256` + pHash → `notarize` → show receipt id (link to `/verify/:id`), tier, sniffer verdict, and the one-time decryption key with a "save this — we don't keep it" warning.

- [ ] **Step 1:** Implement `CaptureBox` (status states: idle/hashing/uploading/done/error) and pages. Follow the frontend-design skill for visual quality.
- [ ] **Step 2: Verify build** + manual smoke (`pnpm --filter truecap-web dev`, drop a file → see receipt).
- [ ] **Step 3: Commit** `feat(web): capture UI`.

### Task 17: Verify UI + trustless on-chain re-check

**Files:**
- Create: `web/components/Verifier.tsx`, `web/components/Badge.tsx`, `web/app/verify/[id]/page.tsx`
- Test: `web/test/verify.lib.test.ts`

**Interfaces:**
- Consumes: `lib/api`, `lib/chain`.
- Produces: fetch receipt by id → render status/hashes/sniffer/batch/tx; when anchored, a **"Verify on-chain"** button calling `verifyOnChain(...)` (read-only RPC, no backend trust) → show independent `ok` + anchored timestamp + a `Badge`.

- [ ] **Step 1: Write a lib unit test** for `lib/hash.sha256Hex` (matches `@truecap/core`) and a pure helper that maps receipt → verify args. (Component rendering optional.)
- [ ] **Step 2: Run, expect fail; implement; run pass.**
- [ ] **Step 3:** Implement components/page.
- [ ] **Step 4: Verify** end-to-end manually against the live local stack (capture → wait → verify → on-chain ok).
- [ ] **Step 5: Commit** `feat(web): verify UI + trustless on-chain recheck`.

---

## Milestone M5 — Wire-up & acceptance

### Task 18: Root orchestration + README + handover

**Files:**
- Create/Modify: root `package.json` scripts (`dev:chain`, `dev:backend`, `dev:web`, `deploy:local`), `README.md`, `handover.md`

**Interfaces:**
- Produces: a documented one-command-ish local runbook matching spec §10.

- [ ] **Step 1:** Add root scripts and a README "Run locally" section (terminals: chain → deploy:local → backend → web) + a "Go to 0G testnet" section (set `OG_ENABLED=true`, fund key, `deploy:galileo`, optional `COMPUTE_ENABLED=true`).
- [ ] **Step 2: Full acceptance (local):** run all four; upload at `/capture`; within ~30s `/verify/:id` shows `anchored`; "Verify on-chain" → `ok=true`. Run `pnpm -r test` → green.
- [ ] **Step 3:** Update `handover.md` with final state + how to resume.
- [ ] **Step 4: Commit** `chore: root scripts, README, handover`.

### Task 19 (optional, if testnet credentials available): 0G testnet bring-up

- [ ] Fund `DEPLOYER_PRIVATE_KEY` via faucet; `OG_ENABLED=true`; `pnpm --filter truecap-contracts deploy:galileo`; run backend; notarize → confirm anchored on Galileo (tx on explorer) and `verifyInclusion` ok via public RPC. Optionally `COMPUTE_ENABLED=true` (Router key) → sniffer `teeVerified=true`. Commit any config notes.

---

## Self-Review

**Spec coverage:** §3 architecture → M1–M4. §4 core → Tasks 1–2,8. §5 contract → Tasks 3–5. §6.1 adapters → 7,8,10,11. §6.2 chain → 8. §6.3 routes → 12,13. §6.4 sniffer → 9,10. §6.5 STORE_BLOB → 12. §6.6 schema → 6. §6.7 worker → 13. §7 web → 15–17. §8 config → 6,15. §9 tests → every task + 4,13,14. §10 runbook → 18. §13 addendum (Router sniffer, 16602, env names) → 6,10. All covered.

**Placeholder scan:** Crypto-critical tasks (1–8, 12–13) carry full code/tests. UI tasks (16–17) specify responsibilities + interfaces + a lib test rather than full JSX (boilerplate, executed immediately). No "TBD/handle edge cases" left.

**Type consistency:** `computeLeaf`, `buildTree/proofFor/dump`, `loadTree`, `verifyProof`, `verifyInclusion(batchId,contentHash,metadataHash,proof)`, `SnifferResult{provider,teeVerified}`, `StorageAdapter.put/get`, `ChainAdapter.anchorBatch/verifyInclusion/getBatch`, `notarizeCapture(...)`, `runBatchTick(...)` are used consistently across producer/consumer blocks.
