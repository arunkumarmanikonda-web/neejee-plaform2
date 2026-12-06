const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const signature = readFileSync(join(__dirname, 'public/brand/identity/lockup.svg')).toString('base64');

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  env: { NEEJEE_SIGNATURE_SRC: 'data:image/svg+xml;base64,' + signature, NEXT_PUBLIC_NEEJEE_SAMPLE_SHOP: (process.env.NEEJEE_ENABLE_SAMPLE_BAG === '1' && process.env.VERCEL_ENV !== 'production') ? '1' : '0' },
  images: {
    formats: ['image/avif', 'image/webp'],
    deviceSizes: [360, 390, 480, 640, 750, 828, 1080, 1200, 1920, 2048, 3840],
    imageSizes: [16, 32, 48, 64, 96, 128, 192, 256, 320],
    remotePatterns: [
      { protocol: 'https', hostname: 'www.genspark.ai' },
      { protocol: 'https', hostname: 'res.cloudinary.com' },
      { protocol: 'https', hostname: '*.s3.amazonaws.com' },
      { protocol: 'https', hostname: 'images.unsplash.com' },
      { protocol: 'https', hostname: '*.supabase.co' },
      { protocol: 'https', hostname: 'fal.media' },
      { protocol: 'https', hostname: '*.fal.media' },
      { protocol: 'https', hostname: 'cdn.fashn.ai' },
      { protocol: 'https', hostname: 'cdn.staging.fashn.ai' },
      { protocol: 'https', hostname: 'v3.fal.media' },
    ],
    minimumCacheTTL: 60 * 60 * 24,
  },
  serverExternalPackages: ['@electric-sql/pglite', '@sparticuz/chromium'],
  outputFileTracingIncludes: {
    '/api/orders/*/invoice': ['./node_modules/@sparticuz/chromium/bin/*.br'],
    '/api/catalog/**': ['./node_modules/@sparticuz/chromium/bin/*.br'],
    '/api/cron/database-recovery': ['./.neejee-postgres/*','./node_modules/@electric-sql/pglite/dist/*.wasm','./node_modules/@electric-sql/pglite/dist/*.data'], '/api/ai/mirror': ['./public/brand/lookbook/*.webp','./public/brand/bazaar/surkh.webp','./public/brand/bazaar/neel.webp','./public/brand/bazaar/haldi.webp','./public/brand/pairing/*.webp'] },
  experimental: { cpus: 2, webpackMemoryOptimizations: true, optimizePackageImports: ['lucide-react'] },
  poweredByHeader: false,
  compress: true,

  async redirects() {
    return [
      { source:'/products/gold-chanderi-saree-magenta-border-f88af', destination:'/products/gold-chanderi-tissue-silk-saree', permanent:true },
      { source:'/api/products/gold-chanderi-saree-magenta-border-f88af', destination:'/api/products/gold-chanderi-tissue-silk-saree', permanent:true },
      { source: '/track/:awb', destination: '/help/track', permanent: false },
      { source: '/seller/orders/:number', destination: '/seller/orders#order-:number', permanent: false },
      { source: '/sellers/apply', destination: '/sell/apply', permanent: true },
      { source: '/catalogue', destination: '/products', permanent: true },
      { source: '/sell', destination: '/sell/apply', permanent: true },
      { source: '/admin/users', destination: '/admin/customers', permanent: true },
      { source: '/admin/catalogue', destination: '/admin/products', permanent: true },
      { source: '/admin/tickets', destination: '/admin/disputes', permanent: true },
      { source: '/account/disputes/:id', destination: '/account/disputes#dispute-:id', permanent: false },
      { source: '/admin/ai-photo-requests/:id', destination: '/admin/ai-photo-requests#request-:id', permanent: false },
      { source: '/forgot-password', has: [{ type: 'query', key: 'role', value: 'seller' }], destination: '/help/contact', permanent: false },
      { source: '/stories', destination: '/journal', permanent: true },
      { source: '/legal/shipping', destination: '/help/shipping', permanent: true },
      { source: '/legal/returns', destination: '/help/returns', permanent: true },

      // Canonical category aliases. These are based on the active Category.slug
      // values in production; legacy and hierarchical URLs remain valid but do
      // not render duplicate/noindex category pages.
      { source: '/suits', destination: '/edits/suits', permanent: false },
      { source: '/sarees', destination: '/edits/sarees', permanent: true },
      { source: '/saree', destination: '/edits/sarees', permanent: true },
      { source: '/categories/sarees', destination: '/edits/sarees', permanent: true },
      { source: '/categories/women/sarees', destination: '/edits/sarees', permanent: true },
      { source: '/jewellery', destination: '/categories/accessories-jewellery', permanent: true },
      { source: '/jewelry', destination: '/categories/accessories-jewellery', permanent: true },
      { source: '/categories/jewellery', destination: '/categories/accessories-jewellery', permanent: true },
      { source: '/categories/accessories/jewellery', destination: '/categories/accessories-jewellery', permanent: true },
      { source: '/banarasi-sarees', destination: '/categories/banarasi-sarees', permanent: true },
      { source: '/categories/women/sarees/banarasi-sarees', destination: '/categories/banarasi-sarees', permanent: true },

      { source: '/admin/taxonomy-ai', destination: '/admin/ai?surface=taxonomy', permanent: false },
      { source: '/admin/taxonomy/ai', destination: '/admin/ai?surface=taxonomy', permanent: false },
      { source: '/admin/meta-accounts', destination: '/admin/ai?surface=meta', permanent: false },
      { source: '/admin/integrations/meta', destination: '/admin/ai?surface=meta', permanent: false },
    ];
  },

  async headers() {
    const securityHeaders = [
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
      { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
      { key: 'Permissions-Policy', value: 'camera=(self), microphone=(), geolocation=(self), payment=(self)' },
      { key: 'Cross-Origin-Opener-Policy', value: 'same-origin-allow-popups' },
      { key: 'X-Permitted-Cross-Domain-Policies', value: 'none' },
      { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
      {
        key: 'Content-Security-Policy',
        value: "base-uri 'self'; object-src 'none'; frame-ancestors 'self'; upgrade-insecure-requests",
      },
    ];

    return [
      {
        source: '/brand/:path*',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }],
      },
      {
        source: '/manifest.json',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=3600' }],
      },
      {
        source: '/api/facets',
        headers: [{ key: 'Cache-Control', value: 'public, s-maxage=45, stale-while-revalidate=180' }],
      },
      {
        source: '/(.*)',
        headers: securityHeaders,
      },
      ...['/staff/:path*','/admin/:path*','/account/:path*','/api/admin/:path*','/api/me','/api/account/:path*','/api/orders/:path*','/api/order-returns/:path*','/api/ai/media'].map(source => ({
        source, headers: [
          { key:'Cache-Control', value:'private, no-store, max-age=0' },
          { key:'X-Robots-Tag', value:'noindex, nofollow, noarchive' },
          { key:'Referrer-Policy', value:'no-referrer' },
        ],
      })),
    ];
  },
};

module.exports = nextConfig;