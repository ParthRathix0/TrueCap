import { defineManifest } from "@crxjs/vite-plugin";

export default defineManifest({
  manifest_version: 3,
  name: "TrueCap",
  version: "0.1.0",
  description: "Cryptographic receipts for what you capture from the live web.",
  action: { default_popup: "src/popup/popup.html", default_title: "TrueCap" },
  background: { service_worker: "src/background.ts", type: "module" },
  options_page: "src/options/options.html",
  permissions: ["activeTab", "tabs", "contextMenus", "scripting", "storage", "notifications"],
  // <all_urls> lets the service worker fetch right-clicked image bytes across
  // origins (bypassing page CORS). Narrow this before any public release.
  host_permissions: ["http://localhost:8080/*", "<all_urls>"],
  icons: { "16": "icons/icon-16.png", "48": "icons/icon-48.png", "128": "icons/icon-128.png" },
});
