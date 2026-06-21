import { writeFileSync, readFileSync, existsSync, mkdirSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { sha256Hex } from "@truecap/core";
import type { Config } from "../config.js";

export interface StorageAdapter {
  /** Persist bytes, returning a URI (`local://<sha256>` or `0g://<root>`). */
  put(data: Uint8Array, name: string): Promise<string>;
  /** Retrieve bytes previously stored under `uri`. */
  get(uri: string): Promise<Uint8Array>;
}

/** Filesystem-backed, content-addressed storage for local-first mode. */
export class LocalFsStorage implements StorageAdapter {
  constructor(private readonly root: string) {
    mkdirSync(root, { recursive: true });
  }

  async put(data: Uint8Array, _name: string): Promise<string> {
    const hex = sha256Hex(data).slice(2);
    writeFileSync(join(this.root, hex), Buffer.from(data));
    return `local://${hex}`;
  }

  async get(uri: string): Promise<Uint8Array> {
    if (!uri.startsWith("local://")) throw new Error(`LocalFsStorage cannot read uri: ${uri}`);
    const hex = uri.slice("local://".length);
    const p = join(this.root, hex);
    if (!existsSync(p)) throw new Error(`content not found: ${uri}`);
    return new Uint8Array(readFileSync(p));
  }
}

/**
 * 0G Storage adapter. The SDK is lazy-imported so local-first never loads it.
 * To use this path: install the 0G TS SDK in the backend, e.g.
 *   pnpm --filter truecap-backend add @0gfoundation/0g-ts-sdk
 */
export function makeOgStorage(cfg: Config): StorageAdapter {
  async function loadSdk(): Promise<any> {
    try {
      // @ts-ignore optional peer, resolved at runtime when OG is enabled
      return await import("@0gfoundation/0g-ts-sdk");
    } catch {
      try {
        // @ts-ignore legacy mirror
        return await import("@0glabs/0g-ts-sdk");
      } catch {
        throw new Error(
          "0G storage SDK not installed. Run: pnpm --filter truecap-backend add @0gfoundation/0g-ts-sdk",
        );
      }
    }
  }

  return {
    async put(data: Uint8Array, name: string): Promise<string> {
      const { Indexer, ZgFile } = await loadSdk();
      const { ethers } = await import("ethers");
      const provider = new ethers.JsonRpcProvider(cfg.zerog.storageRpc);
      const wallet = new ethers.Wallet(cfg.deployerKey, provider);
      const indexer = new Indexer(cfg.zerog.storageIndexer);

      const tmp = join(tmpdir(), `tc-${Date.now()}-${name}`);
      writeFileSync(tmp, Buffer.from(data));
      try {
        const file = await ZgFile.fromFilePath(tmp);
        const [tree, treeErr] = await file.merkleTree();
        if (treeErr) throw new Error(`0G merkle failed: ${treeErr}`);
        const rootHash = tree.rootHash();
        const [, uploadErr] = await indexer.upload(file, cfg.zerog.storageRpc, wallet);
        if (uploadErr) throw new Error(`0G upload failed: ${uploadErr}`);
        await file.close();
        return `0g://${rootHash}`;
      } finally {
        try {
          unlinkSync(tmp);
        } catch {
          /* ignore */
        }
      }
    },

    async get(uri: string): Promise<Uint8Array> {
      const { Indexer } = await loadSdk();
      const indexer = new Indexer(cfg.zerog.storageIndexer);
      const root = uri.replace(/^0g:\/\//, "");
      const tmp = join(tmpdir(), `tc-dl-${Date.now()}`);
      const err = await indexer.download(root, tmp, true);
      if (err) throw new Error(`0G download failed: ${err}`);
      const buf = readFileSync(tmp);
      try {
        unlinkSync(tmp);
      } catch {
        /* ignore */
      }
      return new Uint8Array(buf);
    },
  };
}
