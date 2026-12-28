import type { NextConfig } from "next";
// Baked at build time. Default to "" (fail-closed) — never assume localhost in
// the deployed bundle. Render/docker-compose must pass the real backend URL.
const proxyTarget = (process.env.API_PROXY_TARGET ?? "").replace(/\/+$/, "");

const nextConfig: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  experimental: {
    proxyTimeout: 120000,
  },
  async rewrites() {
    return [
      ...(proxyTarget
        ? [{ source: "/api/:path*", destination: `${proxyTarget}/:path*` }]
        : []),
      // Registrars browse /registrar/* while the pages still live under /admin.
      {
        source: "/registrar/school-profile",
        destination: "/admin/data-seeder",
      },
      { source: "/registrar/:path*", destination: "/admin/:path*" },
    ];
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          {
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },
          {
            key: "Permissions-Policy",
            value:
              "camera=(self), microphone=(self), display-capture=(self), fullscreen=(self), geolocation=(), payment=(), usb=(), interest-cohort=()",
          },
          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
          { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
        ],
      },
    ];
  },
};
export default nextConfig;
