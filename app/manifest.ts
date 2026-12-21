import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Descomunal · Sistema Vitivinícola Integral',
    short_name: 'Descomunal',
    start_url: '/',
    display: 'standalone',
    background_color: '#ffffff',
    theme_color: '#6b1f2a',
    lang: 'es-AR',
    icons: [{ src: '/icon.png', sizes: '512x512', type: 'image/png' }],
  };
}
