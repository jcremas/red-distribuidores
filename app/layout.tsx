import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Red de Distribuidores — Descomunal',
  description: 'Gestión de distribuidores oficiales',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es-AR">
      <body className="min-h-screen bg-neutral-50 text-neutral-900 antialiased">{children}</body>
    </html>
  );
}
