import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  ...(process.env.VERCEL ? {} : { output: "standalone" }),
  outputFileTracingIncludes: {
    "/api/agent": ["./skills/**/*"],
    "/api/skills": ["./skills/**/*"],
  },
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
