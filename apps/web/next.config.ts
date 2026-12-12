import path from "node:path";
import type { NextConfig } from "next";

// Keep HttpOnly cookies first-party even when the API runs on another host.
const api = (process.env.API_URL || process.env.NEXT_PUBLIC_API_URL ||
  "http://localhost:3001/api").replace(/\/+$/, "");

const nextConfig: NextConfig = {
  turbopack: { root: path.resolve(__dirname, "../..") },
  outputFileTracingRoot: path.resolve(__dirname, "../.."),
  ...(process.env.DOCKER_STANDALONE === "1" ? { output: "standalone" } : {}),
  async rewrites() {
    return [{ source: "/backend/:path*", destination: api + "/:path*" }];
  },
};

export default nextConfig;
