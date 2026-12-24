import { redirect } from 'next/navigation';

// La tienda es el inicio del portal (/cliente). Esta ruta queda para los enlaces viejos.
export default async function Catalogo({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const u = new URLSearchParams();
  for (const k of ['marca', 'q', 'orden'] as const) if (sp[k]) u.set(k, sp[k]!);
  redirect(`/cliente${u.size ? `?${u}` : ''}`);
}
