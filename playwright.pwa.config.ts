import { defineConfig } from "@playwright/test";
import base from "./playwright.config";
export default defineConfig({
  ...base,
  testMatch: "calling.pwa.spec.ts",
  outputDir: "artifacts/pwa-browser",
  use: { ...base.use, baseURL: "http://127.0.0.1:5196" },
  webServer: {
    command:
      "node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port 5196 --strictPort",
    url: "http://127.0.0.1:5196",
    reuseExistingServer: false,
  },
});
