import type { NextConfig } from "next";

const lanOrigins = (process.env.ALTAYEB_LAN_IPS || "")
  .split(",")
  .map((value) => value.trim())
  .filter(Boolean);

const nextConfig: NextConfig = {
  allowedDevOrigins: lanOrigins,
  rewrites: async () => [
    { source: "/api/:path*", destination: "http://127.0.0.1:3001/api/:path*" },
  ],
  redirects: async () => [
    { source: "/management/roles", destination: "/hr/roles", permanent: false },
    {
      source: "/management/roles/:path*",
      destination: "/hr/roles/:path*",
      permanent: false,
    },
  ],
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
