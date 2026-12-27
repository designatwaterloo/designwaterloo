import type { NextConfig } from "next";

const PRIVATE = [{ key: "Cache-Control", value: "private, no-store" }];

const nextConfig: NextConfig = {
  distDir: process.env.NEXT_BUILD_DIR || ".next",
  images: {
    // Profile photos get a new address whenever they change, so a resized copy never goes out of date.
    minimumCacheTTL: 31 * 24 * 60 * 60,
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'cdn.sanity.io',
        // Only our own pictures: anyone can put a file on Sanity's image host.
        pathname: '/images/6829eqjs/production/**',
      },
      {
        protocol: 'https',
        hostname: 'skalyworwmxcofolgnjs.supabase.co',
        pathname: '/storage/**',
      },
    ],
  },
  // For the CDN in front of the site, which keys on the address alone and ignores
  // Vary and cookies. Without these it could answer one visitor with a copy meant for another.
  async headers() {
    return [
      // Pictures and icons in public/: a replaced one shows within an hour or two.
      { source: "/:file([^/]+\\.(?:svg|png|jpe?g))", headers: [{ key: "Cache-Control", value: "public, max-age=3600, s-maxage=3600" }] },
      // Signed-in visitors are redirected away from here.
      { source: "/sign-in", headers: PRIVATE },
      // Next's in-app navigation data shares its page's address. Last, so it wins.
      { source: "/:path*", has: [{ type: "header", key: "rsc" }], headers: PRIVATE },
    ];
  },
};

export default nextConfig;
