import type { NextConfig } from "next";
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";

// The default local server uses the isolated member database. Keep its key server-only.
if (process.env.NODE_ENV === "development" &&
    process.env.NEXT_PUBLIC_SUPABASE_URL === "https://lusshzmyivdwnailwalv.supabase.co" &&
    !process.env.SUPABASE_SERVICE_ROLE_KEY && process.env.ARTFOLIO_MEMBERS_ENABLED === "true") {
  const test = parseEnv(readFileSync(".env.m2.local", "utf8"));
  if (test.NEXT_PUBLIC_SUPABASE_URL !== process.env.NEXT_PUBLIC_SUPABASE_URL || !test.SUPABASE_SERVICE_ROLE_KEY)
    throw new Error("Check isolated Artfolio member configuration.");
  process.env.SUPABASE_SERVICE_ROLE_KEY = test.SUPABASE_SERVICE_ROLE_KEY;
}

const cspHeader = `
  default-src 'self';
  script-src 'self' 'unsafe-eval' 'unsafe-inline' https://checkout.razorpay.com https://api.razorpay.com;
  style-src 'self' 'unsafe-inline' https://fonts.googleapis.com;
  img-src 'self' blob: data: https://res.cloudinary.com https://images.unsplash.com https://img.youtube.com https://i.ytimg.com https://*.supabase.co https://*.razorpay.com;
  font-src 'self' data: https://fonts.gstatic.com;
  connect-src 'self' blob: https://api.cloudinary.com https://*.supabase.co wss://*.supabase.co https://api.razorpay.com https://lumberjack.razorpay.com https://checkout.razorpay.com;
  frame-src 'self' https://api.razorpay.com https://checkout.razorpay.com;
  object-src 'none';
  base-uri 'self';
  form-action 'self';
  frame-ancestors 'self';
`.replace(/\s{2,}/g, " ").trim();

const nextConfig: NextConfig = {
  reactStrictMode: true,
  ...(process.env.ARTFOLIO_CHECK_BUILD === "true" ? { distDir: ".next-check" } :
    process.env.ARTFOLIO_M2_ISOLATED_DEV === "true" ? { distDir: ".next-m2" } : {}),
  turbopack: { root: process.cwd() },
  outputFileTracingRoot: process.cwd(),
  images: {
    formats: ["image/avif", "image/webp"],
    remotePatterns: [
      ...(process.env.NEXT_PUBLIC_SUPABASE_URL
        ? [{ protocol: "https" as const, hostname: new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).hostname }]
        : []),
      {
        protocol: "https",
        hostname: "res.cloudinary.com",
      },
      {
        protocol: "https",
        hostname: "images.unsplash.com",
      },
    ],
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          {
            key: "Content-Security-Policy",
            value: cspHeader,
          },
          {
            key: "X-Frame-Options",
            value: "SAMEORIGIN",
          },
          {
            key: "X-Content-Type-Options",
            value: "nosniff",
          },
          {
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },
          {
            key: "Permissions-Policy",
            value: "camera=(self), microphone=(), geolocation=()",
          },
          {
            key: "Strict-Transport-Security",
            value: "max-age=63072000; includeSubDomains; preload",
          },
          {
            key: "Cross-Origin-Opener-Policy",
            value: "same-origin-allow-popups",
          },
          {
            key: "X-DNS-Prefetch-Control",
            value: "on",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
