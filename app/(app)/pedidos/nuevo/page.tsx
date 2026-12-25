import { redirect } from 'next/navigation';
import { sesion } from '@/lib/auth';

// El pedido nuevo se carga en el panel lateral de Pedidos (internos) o en la tienda (distribuidores). Esta ruta queda para los enlaces viejos.
export default async function NuevoPedido({ searchParams }: { searchParams: Promise<{ error?: string; d?: string; dep?: string }> }) {
  const sp = await searchParams;
  const { interno } = await sesion();
  if (!interno) redirect(`/pedidos/tienda${sp.dep ? `?dep=${sp.dep}` : ''}`);
  const u = new URLSearchParams({ nuevo: '1' });
  for (const k of ['d', 'dep', 'error'] as const) if (sp[k]) u.set(k, sp[k]!);
  redirect(`/pedidos?${u}`);
}
