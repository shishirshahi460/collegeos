import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // texas.localhost:3000 jasta subdomain ma dev server (HMR, scripts) chalaauna.
  allowedDevOrigins: ['*.localhost'],
};

export default nextConfig;