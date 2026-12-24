import type { NextConfig } from 'next';

const dev = process.env.NODE_ENV === 'development';

// Pages are static, so Next's inline bootstrap scripts cannot carry a nonce: 'unsafe-inline' stays for scripts.
// Everything else is closed: no third-party origins, no framing, no plugins, no form posts elsewhere.
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ''}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  `connect-src 'self'${dev ? ' ws:' : ''}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

// `npm run build:pages` makes a static copy for GitHub Pages: no server, so no API routes and no response headers.
// Every page is a .tsx file and every API route a .ts file, so leaving out .ts leaves out the API.
const pages: NextConfig = {
  output: 'export',
  basePath: '/whywrong',
  trailingSlash: true,
  pageExtensions: ['tsx'],
  // The policy travels in a meta tag there, where frame-ancestors is not allowed.
  env: { NEXT_PUBLIC_PAGES_CSP: csp.replace("; frame-ancestors 'none'", '') },
};

const headers: NextConfig['headers'] = async () => {
  return [{
    source: '/(.*)',
    headers: [
      { key: 'Content-Security-Policy', value: csp },
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'X-Frame-Options', value: 'DENY' },
      { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
      { key: 'Permissions-Policy', value: 'camera=(self), microphone=(), geolocation=()' },
      { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
    ],
  }];
};

const nextConfig: NextConfig = {
  poweredByHeader: false,
  outputFileTracingIncludes: { '/api/**': ['./src/server/prompts/*.md'] },
  turbopack: {
    root: import.meta.dirname,
    rules: { '*.css': { loaders: ['@tailwindcss/turbopack'], as: '*.css' } },
  },
  ...(process.env.PAGES ? pages : { headers }),
};

export default nextConfig;
