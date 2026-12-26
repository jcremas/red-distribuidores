import type { Metadata } from 'next';
import { Cormorant_Garamond, DM_Sans } from 'next/font/google';
import './globals.css';
import Script from 'next/script';
import { SCRIPT_TEMA } from '@/components/svi/tema-script';
import { huellaVersion } from '@/lib/version';

// Tipografías del estilo 3.0: DM Sans en toda la app (font-svi) y Cormorant Garamond para títulos y números grandes (font-display).
const dmSans = DM_Sans({ subsets: ['latin'], variable: '--font-svi', display: 'swap' });
const cormorant = Cormorant_Garamond({ subsets: ['latin'], weight: ['600'], variable: '--font-display', display: 'swap' });

export const metadata: Metadata = {
  title: 'Sistema Vitivinícola Integral — Descomunal',
  description: 'Bodega, calidad y red de distribuidores de Descomunal Wines',
  // la pestaña compara esta marca con la de su propio código para avisar que hay una versión nueva (AvisarCambios)
  other: { 'svi-version': huellaVersion() },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es-AR" className={`${dmSans.variable} ${cormorant.variable}`} suppressHydrationWarning>
      <body className="min-h-screen">
        <Script id="svi-tema" strategy="beforeInteractive">{SCRIPT_TEMA}</Script>
        {children}</body>
    </html>
  );
}
