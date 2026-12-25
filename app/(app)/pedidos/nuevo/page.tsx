import { redirect } from 'next/navigation';
import { sesion } from '@/lib/auth';

// El pedido nuevo se carga en la tienda (/pedidos/tienda) para todos. Esta ruta queda para los enlaces viejos.
export default async function NuevoPedido({ searchParams }: { searchParams: Promise<{ error?: string; d?: string; dep?: string }> }) {
  const sp = await searchParams;
  const { interno } = await sesion();
  // Todos piden desde la tienda; un error viejo vuelve al panel (carga rápida), que es de donde venía.
  if (sp.error && interno) {
    const u = new URLSearchParams({ nuevo: '1' });
    for (const k of ['d', 'dep', 'error'] as const) if (sp[k]) u.set(k, sp[k]!);
    redirect(`/pedidos?${u}`);
  }
  const u = new URLSearchParams();
  for (const k of (interno ? ['d', 'dep'] : ['dep']) as ('d' | 'dep')[]) if (sp[k]) u.set(k, sp[k]!);
  redirect(`/pedidos/tienda${u.size ? `?${u}` : ''}`);
}
