import { defineConfig, devices } from "@playwright/test";
import { resolveDatabaseUrls } from "./src/db/target";

// The demo path, end to end, against a production build on the Neon "test" branch with no API key.
// Run with `npm run test:e2e` (sets PLAYWRIGHT_BROWSERS_PATH=0: browsers live in node_modules).
const PORT = 3210;
const urls = resolveDatabaseUrls("test");

export default defineConfig({
  testDir: "tests/e2e",
  globalSetup: "./tests/support/test-db.ts",
  fullyParallel: false,
  workers: 1,
  reporter: "list",
  use: { baseURL: `http://localhost:${PORT}`, trace: "retain-on-failure" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: `npm run build && npx next start -p ${PORT}`,
    url: `http://localhost:${PORT}/api/health/db`,
    timeout: 300_000,
    reuseExistingServer: false,
    stdout: "ignore",
    stderr: "pipe",
    env: {
      ...process.env,
      DATABASE_URL: urls.pooled,
      // Offline mode: the demo path must work with no API key.
      ANTHROPIC_API_KEY: "",
      LLM_MODEL: "",
      ENABLE_LIVE_LLM: "",
    },
  },
});
