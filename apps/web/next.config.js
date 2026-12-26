/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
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
        // item and AI image/video generation lives in /content/generate?tab=media.
        source: '/media',
        destination: '/content/items',
        permanent: false,
      },
    ];
  },
};

export default nextConfig;
