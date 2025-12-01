// next.config.ts
/** @type {import('next').NextConfig} */
const nextConfig = {
  // Enable experimental features for file uploads
  experimental: {
    serverActions: {
      bodySizeLimit: '10mb', // Allow 10MB file uploads
    },
  },

  // Webpack configuration for Node.js modules
  webpack: (config, { isServer }) => {
    if (isServer) {
      // Handle Node.js native modules
      config.externals = config.externals || [];
      config.externals.push({
        'utf-8-validate': 'commonjs utf-8-validate',
        bufferutil: 'commonjs bufferutil',
        canvas: 'commonjs canvas',
      });

      // Force IPv4 DNS resolution to fix Convex ETIMEDOUT issues
      config.resolve.fallback = {
        ...config.resolve.fallback,
        dns: false,
      };
    } else {
      // For client-side, mark Node.js modules as external
      config.resolve.fallback = {
        ...config.resolve.fallback,
        dns: false,
        'dns/promises': false,
        https: false,
        http: false,
        net: false,
        tls: false,
        fs: false,
      };
    }

    // Handle .node files (for native modules like pdf-parse)
    config.module.rules.push({
      test: /\.node$/,
      use: 'node-loader',
    });

    return config;
  },

  // Environment variables available to the client
  env: {
    NEXT_PUBLIC_API_URL:
      process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000',
  },
};

module.exports = nextConfig;
