import { defineConfig } from "@playwright/test";

// The built app on the committed fixture snapshot: no INDEC key, the same numbers on every run.
export default defineConfig({
  testDir: "e2e",
  testMatch: "*.e2e.ts",
  forbidOnly: !!process.env.CI,
  use: { baseURL: "http://localhost:3100" },
  webServer: {
    command: "npm run build && npm start -- -p 3100",
    url: "http://localhost:3100",
    env: { SNAPSHOT_FIXTURE: "test/fixtures/snapshot-202609.json" },
    timeout: 300_000,
  },
});
