import QRCode from 'qrcode';
import { headers } from 'next/headers';

// URL base de la app (para que el QR abra la vasija desde el celular).
export async function urlBase() {
  const h = await headers();
  const host = h.get('x-forwarded-host') ?? h.get('host');
  if (host) return `${h.get('x-forwarded-proto') ?? 'https'}://${host}`;
  return process.env.NEXT_PUBLIC_SITE_URL ?? '';
}

// Imagen SVG del QR como data URL (se muestra con <img>, sin insertar HTML).
export async function qrDataUrl(texto: string) {
  const svg = await QRCode.toString(texto, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' });
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}
