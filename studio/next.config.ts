import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  ...(process.env.VERCEL ? {} : { output: "standalone" }),
  outputFileTracingIncludes: {
    "/api/agent": ["./skills/**/*"],
  },
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
