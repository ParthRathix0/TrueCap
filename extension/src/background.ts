import type { CaptureKind } from "@truecap/core";
import { sha256Hex, dataUrlToBytes } from "./lib/hash.js";
import { getOrCreateKeypair, signAttestation } from "./lib/sign.js";
import { getSettings, addReceipt, type Receipt } from "./lib/storage.js";
import { notarize } from "./lib/api.js";

const MENU_PAGE = "truecap-page";
const MENU_IMAGE = "truecap-image";

chrome.runtime.onInstalled.addListener(async () => {
  await getOrCreateKeypair(); // generate identity on first install
  chrome.contextMenus.create({ id: MENU_PAGE, title: "TrueCap this page", contexts: ["page"] });
  chrome.contextMenus.create({ id: MENU_IMAGE, title: "TrueCap this image", contexts: ["image"] });
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  try {
    if (info.menuItemId === MENU_PAGE && tab) {
      await captureVisibleTab(tab);
    } else if (info.menuItemId === MENU_IMAGE && info.srcUrl && tab) {
      await captureImage(info.srcUrl, tab);
    }
  } catch (e) {
    notifyError(e);
  }
});

// Popup → SW messages.
chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.type === "capture-tab") {
    (async () => {
      try {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        if (!tab) throw new Error("no active tab");
        const receipt = await captureVisibleTab(tab);
        sendResponse({ ok: true, receipt });
      } catch (e) {
        sendResponse({ ok: false, error: (e as Error).message });
      }
    })();
    return true; // async response
  }
  return false;
});

async function captureVisibleTab(tab: chrome.tabs.Tab): Promise<Receipt> {
  const dataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, { format: "png" });
  const bytes = dataUrlToBytes(dataUrl);
  return captureAndNotarize(bytes, "image", tab.url ?? "", tab.title ?? "");
}

async function captureImage(srcUrl: string, tab: chrome.tabs.Tab): Promise<Receipt> {
  // Extension fetch with host_permissions bypasses page CORS, so we get the
  // image's real bytes rather than re-encoded canvas pixels.
  const res = await fetch(srcUrl);
  if (!res.ok) throw new Error(`fetch image failed: ${res.status}`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  return captureAndNotarize(bytes, "image", srcUrl, tab.title ?? "");
}

/** The shared path: hash → sign → notarize → persist → toast. */
async function captureAndNotarize(
  bytes: Uint8Array,
  kind: CaptureKind,
  url: string,
  title: string,
): Promise<Receipt> {
  const settings = await getSettings();
  const { privHex, pubHex } = await getOrCreateKeypair();
  const capturedAt = Date.now();
  const contentHash = sha256Hex(bytes);

  const deviceAttestation = await signAttestation(privHex, {
    contentHash,
    url,
    title,
    capturedAt,
    extensionPubKey: pubHex,
  });

  const resp = await notarize(settings.apiBase, bytes, {
    kind,
    source: "native",
    capturedAt,
    url,
    title,
    extensionPubKey: pubHex,
    deviceAttestation,
  });

  const receipt: Receipt = {
    id: resp.id,
    tier: resp.tier,
    attested: resp.attested,
    url,
    title,
    capturedAt,
  };
  await addReceipt(receipt);

  chrome.notifications?.create?.({
    type: "basic",
    iconUrl: "icons/icon-48.png",
    title: resp.tier === "native" ? "TrueCap: native ✓" : `TrueCap: ${resp.tier}`,
    message: `Receipt ${resp.id.slice(0, 8)}… — ${settings.webBase}/verify/${resp.id}`,
  });

  return receipt;
}

function notifyError(e: unknown) {
  chrome.notifications?.create?.({
    type: "basic",
    iconUrl: "icons/icon-48.png",
    title: "TrueCap failed",
    message: (e as Error).message ?? "unknown error",
  });
}
