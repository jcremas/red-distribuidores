import { readFileSync } from 'node:fs';

// Versión visible en la app: se calcula al compilar (Vercel define las variables VERCEL_*).
const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));
const e = process.env;
// En una Preview, Vercel da el número de PR; en producción sale del mensaje del merge ("Merge pull request #3 ...").
const pr = e.VERCEL_GIT_PULL_REQUEST_ID || (e.VERCEL_GIT_COMMIT_MESSAGE ?? '').match(/#(\d+)/)?.[1] || '';

/** @type {import('next').NextConfig} */
const nextConfig = {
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
