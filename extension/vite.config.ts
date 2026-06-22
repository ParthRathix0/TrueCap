import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { crx } from "@crxjs/vite-plugin";
import manifest from "./manifest.config.js";

export default defineConfig({
  plugins: [react(), crx({ manifest })],
  // @truecap/core is a workspace ESM package; let Vite pre-bundle it.
  optimizeDeps: { include: ["@truecap/core"] },
  build: { target: "esnext", outDir: "dist" },
  server: { port: 5174, strictPort: true },
});
