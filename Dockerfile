# TrueCap backend — built from the pnpm monorepo, for Railway (or any Docker host).
# Build context = repo root.
FROM node:20-bookworm-slim AS build
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ ca-certificates \
  && rm -rf /var/lib/apt/lists/*
RUN corepack enable && corepack prepare pnpm@10.33.0 --activate
WORKDIR /app
COPY . .
# Native deps (better-sqlite3, sharp) build via the onlyBuiltDependencies allowlist in package.json.
RUN pnpm install --frozen-lockfile
RUN pnpm --filter @truecap/core build && pnpm --filter truecap-backend build

FROM node:20-bookworm-slim AS runtime
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=build /app /app
ENV NODE_ENV=production
# Railway injects PORT; the app reads it. SQLite lives on a mounted volume (DATABASE_URL=file:/data/truecap.db).
# The backend resolves the contract address from contracts/deployments/galileo.json (committed) or TRUECAP_CONTRACT_ADDRESS.
WORKDIR /app/backend
CMD ["node", "dist/index.js"]
