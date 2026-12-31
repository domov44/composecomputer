const wordpressHost = process.env.NEXT_PUBLIC_WORDPRESS_API_URL
  ? new URL(process.env.NEXT_PUBLIC_WORDPRESS_API_URL).hostname.replace(/^www\./, "")
  : null;

const nextConfig = {
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
      },
    },
  },
  // Links shared when the configurator was on the home page.
  redirects: async () => [
    { source: "/", has: [{ type: "query", key: "config" }], destination: "/build", permanent: false },
  ],
  compiler: {
    styledComponents: true,
  },
  images: {
    remotePatterns: [
      // WordPress may serve its media with or without "www".
      ...(wordpressHost ? [wordpressHost, `www.${wordpressHost}`] : []).map((hostname) => ({
        protocol: 'https' as const,
        hostname,
        port: '',
        pathname: '/wp-content/uploads/**',
      })),
      {
        protocol: 'http',
        hostname: '1.gravatar.com',
        port: '',
        pathname: '/avatar/**',
      },
      {
        protocol: 'https',
        hostname: 'secure.gravatar.com',
        port: '',
        pathname: '/avatar/**',
      },
    ],
  },
};

export default nextConfig;
