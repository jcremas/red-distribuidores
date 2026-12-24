import type { Metadata } from 'next';
import { Cormorant_Garamond, DM_Sans } from 'next/font/google';
import './globals.css';

// Tipografías del estilo 3.0: por ahora solo las usan las pantallas nuevas (font-svi, font-display).
const dmSans = DM_Sans({ subsets: ['latin'], variable: '--font-svi', display: 'swap' });
const cormorant = Cormorant_Garamond({ subsets: ['latin'], weight: ['600'], variable: '--font-display', display: 'swap' });

export const metadata: Metadata = {
  title: 'Sistema Vitivinícola Integral — Descomunal',
  description: 'Bodega, calidad y red de distribuidores de Descomunal Wines',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es-AR" className={`${dmSans.variable} ${cormorant.variable}`}>
      <body className="min-h-screen bg-neutral-50 text-neutral-900 antialiased">{children}</body>
    </html>
  );
}
