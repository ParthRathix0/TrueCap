# TrueCap — Production Deploy (0G testnet, nothing local)

Topology: **UI on Vercel** · **API on Railway** · **chain + storage + compute on 0G Galileo testnet**.
The contract is already deployed: `TrueCapAnchor` @ `0x63510d487EF6a1CFe2A838b925fCbc771cc32E98` (chain 16602).

```
Browser ── Vercel (Next.js UI) ── HTTPS ──▶ Railway (Express API + 30s batch worker)
   │                                              │  signs anchor txs · uploads manifests
   └──────── reads 0G RPC directly ──────────────┴──▶ 0G Galileo: Chain · Storage · Compute
            (trustless on-chain verify)
```

## 1. API on Railway (Docker)

Railway builds the repo-root `Dockerfile` (multi-stage pnpm monorepo build) per `railway.toml`.

**Persistent volume (required for the SQLite DB):** add a Railway **Volume mounted at `/data`**.

**Service environment variables:**
```
OG_ENABLED=true
ZEROG_RPC_URL=https://evmrpc-testnet.0g.ai
ZEROG_CHAIN_ID=16602
ZEROG_STORAGE_INDEXER_URL=https://indexer-storage-testnet-turbo.0g.ai
ZEROG_STORAGE_RPC_URL=https://evmrpc-testnet.0g.ai
STORE_BLOB=true
DEPLOYER_PRIVATE_KEY=0x...        # the funded testnet wallet (anchor signer + storage payer)
TRUECAP_CONTRACT_ADDRESS=0x63510d487EF6a1CFe2A838b925fCbc771cc32E98
DATABASE_URL=file:/data/truecap.db
BATCH_INTERVAL_MS=30000
BATCH_MAX_SIZE=512
# 0G Compute (optional — falls back to local heuristic until the Router account has credit):
COMPUTE_ENABLED=true
ZEROG_COMPUTE_BASE_URL=https://router-api-testnet.integratenetwork.work/v1
ZEROG_COMPUTE_API_KEY=sk-...
ZEROG_COMPUTE_MODEL=qwen/qwen2.5-omni-7b
TEE_PROVIDER_ADDRESS=0xa48f01287233509FD694a22Bf840225062E67836
TEE_SIGNER_ADDRESS=0x83df4B8EbA7c0B3B740019b8c9a77ffF77D508cF
```
Railway injects `PORT` automatically; the app reads it. Health check: `GET /health`.

## 2. UI on Vercel (Next.js, standalone)

The web app has **no workspace dependency** (sha256 is inlined), but it's still a pnpm-workspace member,
so configure the Vercel project:
- **Root Directory:** `web`
- **Include source files outside of the Root Directory:** **ON** (so the root lockfile/workspace resolve)
- Framework: Next.js (auto). `web/vercel.json` pins install/build commands.

**Project environment variables:**
```
NEXT_PUBLIC_API=https://<your-railway-api>.up.railway.app
NEXT_PUBLIC_RPC_URL=https://evmrpc-testnet.0g.ai
NEXT_PUBLIC_CONTRACT_ADDRESS=0x63510d487EF6a1CFe2A838b925fCbc771cc32E98
```

## 3. Order of operations
1. Deploy the **API to Railway** (with the volume + env vars) → get its public URL.
2. Set `NEXT_PUBLIC_API` to that URL, deploy the **UI to Vercel** → get its URL.
3. Smoke test: open the Vercel URL → Capture a file → within ~30s the receipt is `anchored` on 0G →
   "Verify on-chain" returns ok → drop the same file into "Is this the real file?" → **Authentic**.

## Still requires your action for *full* functionality
- **Fund the wallet** (`DEPLOYER_PRIVATE_KEY`) at https://faucet.0g.ai — anchoring + storage cost testnet OG.
- **0G Compute credit:** the Router key is valid but the pc.0g.ai account returns `402 Insufficient balance`.
  Add credit there for live TEE verdicts; until then the sniffer transparently falls back to the local heuristic.
