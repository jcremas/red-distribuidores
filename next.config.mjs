import { readFileSync } from 'node:fs';

// Versión visible en la app: se calcula al compilar (Vercel define las variables VERCEL_*).
const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));
const e = process.env;
// En una Preview, Vercel da el número de PR; en producción sale del mensaje del merge ("Merge pull request #3 ...").
const pr = e.VERCEL_GIT_PULL_REQUEST_ID || (e.VERCEL_GIT_COMMIT_MESSAGE ?? '').match(/#(\d+)/)?.[1] || '';

/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  // Encabezados de seguridad: no se puede embeber la app en otro sitio (clickjacking), el navegador no adivina tipos de archivo
  // y no se filtra la URL completa a sitios externos.
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Content-Security-Policy', value: "frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'" },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
          { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
        ],
      },
    ];
  },
  experimental: { serverActions: { bodySizeLimit: '2mb' } },
  env: {
    NEXT_PUBLIC_APP_VERSION: version,
    NEXT_PUBLIC_APP_PR: pr,
    NEXT_PUBLIC_APP_COMMIT: (e.VERCEL_GIT_COMMIT_SHA ?? '').slice(0, 7),
    NEXT_PUBLIC_APP_RAMA: e.VERCEL_GIT_COMMIT_REF ?? '',
    NEXT_PUBLIC_APP_ENTORNO: e.VERCEL_ENV ?? 'development',
    NEXT_PUBLIC_APP_FECHA: new Date().toISOString(),
  },
};
export default nextConfig;
