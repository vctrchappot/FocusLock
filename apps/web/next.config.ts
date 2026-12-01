import type { NextConfig } from 'next';

const config: NextConfig = {
  // The workspace packages are shipped as TypeScript sources.
  transpilePackages: ['@focuslock/database', '@focuslock/policy-bundle', '@focuslock/policy-schema', '@focuslock/policy-engine', '@focuslock/workspace-engine', '@focuslock/ui'],
  poweredByHeader: false,
  reactStrictMode: true,
  headers() {
    return Promise.resolve([
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
        ],
      },
    ]);
  },
};

export default config;
