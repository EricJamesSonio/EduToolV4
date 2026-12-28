import { NextRequest, NextResponse } from "next/server";

// Baked at build time. Default to "" (fail-closed) — never assume localhost in
// the deployed bundle. Render/docker-compose must pass the real backend URL.
const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? "";
const wsUrl = process.env.NEXT_PUBLIC_WS_URL ?? "";
const socketUrl = process.env.NEXT_PUBLIC_SOCKET_URL ?? "";
const proxyTarget = (process.env.API_PROXY_TARGET ?? "").replace(/\/+$/, "");

// Relative values such as "/api" are not valid CSP sources ('self' covers them).
const cspSources = (...values: string[]) =>
  Array.from(new Set(values.filter((v) => /^(https?|wss?):\/\//.test(v)))).join(
    " ",
  );

const connectSources = cspSources(
  apiUrl,
  proxyTarget,
  wsUrl,
  wsUrl.replace(/^http/, "ws"),
  socketUrl,
  socketUrl.replace(/^http/, "ws"),
);
const imageSources = cspSources(apiUrl, proxyTarget);

export function proxy(request: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const isDev = process.env.NODE_ENV === "development";

  const contentSecurityPolicy = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    `connect-src 'self' ${connectSources} https://*.agora.io wss://*.agora.io`.trim(),
    "media-src 'self' blob:",
    `img-src 'self' data: blob: ${imageSources}`.trim(),
    "font-src 'self'",
    "frame-ancestors 'none'",
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join("; ");

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", contentSecurityPolicy);

  const response = NextResponse.next({
    request: { headers: requestHeaders },
  });
  response.headers.set("Content-Security-Policy", contentSecurityPolicy);
  return response;
}

export const config = {
  matcher: [
    {
      source: "/((?!api|_next/static|_next/image|favicon.ico).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
