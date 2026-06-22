export interface Receipt {
  id: string;
  tier: string;
  attested: boolean;
  url: string;
  title: string;
  capturedAt: number;
}

export interface Settings {
  apiBase: string;
  webBase: string;
}

const DEFAULTS: Settings = {
  apiBase: "http://localhost:8080",
  webBase: "http://localhost:3000",
};

const KEY_PRIV = "tc_priv_hex";
const KEY_SETTINGS = "tc_settings";
const KEY_RECEIPTS = "tc_recent_receipts";
const MAX_RECENT = 10;

export async function getStoredPrivKey(): Promise<string | null> {
  const r = await chrome.storage.local.get(KEY_PRIV);
  return r[KEY_PRIV] ?? null;
}

export async function setStoredPrivKey(hex: string): Promise<void> {
  await chrome.storage.local.set({ [KEY_PRIV]: hex });
}

export async function getSettings(): Promise<Settings> {
  const r = await chrome.storage.local.get(KEY_SETTINGS);
  return { ...DEFAULTS, ...(r[KEY_SETTINGS] ?? {}) };
}

export async function setSettings(s: Settings): Promise<void> {
  await chrome.storage.local.set({ [KEY_SETTINGS]: s });
}

export async function getReceipts(): Promise<Receipt[]> {
  const r = await chrome.storage.local.get(KEY_RECEIPTS);
  return r[KEY_RECEIPTS] ?? [];
}

export async function addReceipt(receipt: Receipt): Promise<void> {
  const list = await getReceipts();
  const next = [receipt, ...list].slice(0, MAX_RECENT);
  await chrome.storage.local.set({ [KEY_RECEIPTS]: next });
}
