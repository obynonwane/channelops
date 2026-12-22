import type { NextConfig } from 'next';
import path from 'node:path';

const config: NextConfig = {
  outputFileTracingRoot: path.join(__dirname, '../'),
  // The build does not repeat lint and typecheck: the ci workflow runs both, and publishing an image requires it to pass.
  eslint: { ignoreDuringBuilds: true },
  typescript: { ignoreBuildErrors: true },
  async redirects() {
    return [{ source: '/features/enterprise', destination: '/pricing', permanent: true }];
  },
};

export default config;
