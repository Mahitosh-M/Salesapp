import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "tests",
  testMatch: "calling.browser.spec.ts",
  workers: 1,
  timeout: 45000,
  expect: { timeout: 12000 },
  reporter: "list",
  outputDir: "artifacts/browser",
  webServer: {
    command: "npm run dev -- --port 5195 --strictPort",
    url: "http://127.0.0.1:5195",
    reuseExistingServer: false,
    env: {
      VITE_USE_EMULATORS: "true",
      VITE_FIREBASE_CONFIG: JSON.stringify({ apiKey: "fake", projectId: "demo-salesapp", authDomain: "demo-salesapp.firebaseapp.com", appId: "demo" }),
      VITE_CISAPP_FIREBASE_CONFIG: JSON.stringify({ apiKey: "fake", projectId: "cisapp-236ab", authDomain: "cisapp-236ab.firebaseapp.com", appId: "demo" }),
    },
  },
  use: {
    baseURL: "http://127.0.0.1:5195",
    headless: true,
    launchOptions: {
      executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
    },
    screenshot: "only-on-failure",
  },
});
