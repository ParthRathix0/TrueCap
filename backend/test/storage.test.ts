import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { LocalFsStorage } from "../src/adapters/storage.js";
import { sha256Hex } from "@truecap/core";

describe("LocalFsStorage", () => {
  let dir: string;
  let store: LocalFsStorage;
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), "tc-store-"));
    store = new LocalFsStorage(dir);
  });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it("round-trips bytes via a content-addressed local:// uri", async () => {
    const data = new TextEncoder().encode("hello truecap");
    const uri = await store.put(data, "x.bin");
    expect(uri).toBe("local://" + sha256Hex(data).slice(2));
    const got = await store.get(uri);
    expect(Buffer.from(got).equals(Buffer.from(data))).toBe(true);
  });

  it("is idempotent for identical content", async () => {
    const data = new TextEncoder().encode("same bytes");
    const a = await store.put(data, "a");
    const b = await store.put(data, "b");
    expect(a).toBe(b);
  });

  it("throws on a non-local uri", async () => {
    await expect(store.get("0g://deadbeef")).rejects.toThrow();
  });

  it("throws when content is missing", async () => {
    await expect(store.get("local://" + "0".repeat(64))).rejects.toThrow();
  });
});
