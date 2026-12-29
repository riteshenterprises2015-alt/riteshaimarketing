/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  experimental: {
    // Import only the icons actually used instead of walking the whole icon barrel.
    optimizePackageImports: ['lucide-react'],
  },
  async rewrites() {
    const apiOrigin = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000').replace(/\/$/, '');
    return [
      {
        // Keep the /api prefix: browser calls /api/leads -> API server /api/leads
        source: '/api/:path*',
        destination: `${apiOrigin}/api/:path*`,
      },
    ];
  },
  async redirects() {
    return [
      {
        // Standalone Media library page is retired. Media is managed per content
        // item (Media Library or computer upload).
        source: '/media',
        destination: '/content/items',
        permanent: false,
      },
      {
        // Retired feature routes now live only on the Coming Soon roadmap tab.
        source: '/content/generate',
        destination: '/coming-soon',
        permanent: false,
      },
      {
        source: '/content/generate/:path*',
        destination: '/coming-soon',
        permanent: false,
      },
      {
        source: '/ads',
        destination: '/coming-soon',
        permanent: false,
      },
      {
        source: '/ads/:path*',
        destination: '/coming-soon',
        permanent: false,
      },
    ];
  },
};

export default nextConfig;
