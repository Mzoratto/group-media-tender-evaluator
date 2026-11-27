import type { NextConfig } from "next";

// D13: every page reads the database (and, from slice 02, the role cookie) per request,
// so Cache Components and partial prefetching are off.
const nextConfig: NextConfig = {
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
