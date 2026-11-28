import type { NextConfig } from "next";

// D13: every page reads the database (and, from slice 02, the role cookie) per request,
// so Cache Components and partial prefetching are off.
const nextConfig: NextConfig = {
  // Slice 13: a self-contained server in .next/standalone for the Docker image; other hosts ignore it.
  output: "standalone",
  // The demo reset re-runs the seed, which reads its documents and saved extractions from disk at run time.
  outputFileTracingIncludes: {
    "/api/demo/reset": ["./seed/offers/files/**/*", "./seed/extractions/**/*.json", "./seed/samples/**/*", "./seed/suggestions/**/*.json"],
  },
  turbopack: {
    // Pin the project root: a package-lock.json in a parent folder must not be picked up.
    root: __dirname,
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
