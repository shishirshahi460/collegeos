import type { NextConfig } from 'next';

const apiInternal = process.env.API_INTERNAL_URL ?? 'http://localhost:4000/api/v1';

const nextConfig: NextConfig = {
  // texas.localhost:3000 jasta subdomain ma dev server chalaauna.
  allowedDevOrigins: ['*.localhost'],
  // Browser ko /api/* Next le API ma pathaucha: same origin, tesaile cookie har subdomain ko aafno.
  async rewrites() {
    return [{ source: '/api/:path*', destination: `${apiInternal}/:path*` }];
  },
};

export default nextConfig;