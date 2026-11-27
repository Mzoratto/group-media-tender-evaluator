import path from "node:path";
import { loadEnv } from "vite";
import { defineConfig } from "vitest/config";

// Unit tests: pure code, no database. Integration tests: Neon branch "test" only. The app code under
// test reads DATABASE_URL, so the integration project points it at TEST_DATABASE_URL.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  return {
    resolve: { alias: { "@": path.resolve(import.meta.dirname, "src") } },
    test: {
      projects: [
        {
          extends: true,
          test: { name: "unit", include: ["src/**/*.test.ts", "seed/**/*.test.ts"], environment: "node" },
        },
        {
          extends: true,
          test: {
            name: "integration",
            include: ["tests/integration/**/*.test.ts"],
            environment: "node",
            env: {
              ...env,
              DATABASE_URL: env.TEST_DATABASE_URL ?? "",
              DATABASE_URL_UNPOOLED: env.TEST_DATABASE_URL_UNPOOLED ?? "",
            },
            globalSetup: ["tests/support/test-db.ts"],
            fileParallelism: false,
            testTimeout: 60_000,
            hookTimeout: 180_000,
          },
        },
      ],
    },
  };
});
