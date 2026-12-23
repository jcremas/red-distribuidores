import { redirect } from 'next/navigation';
import { sesionCliente } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { Nav, type Grupo } from '@/components/Nav';

async function salir() {
  'use server';
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect('/login');
}

// Portal de los clientes de la red (vinotecas y restaurantes que le compran a un distribuidor).
// No ven precios de compra del distribuidor, costos ni datos de otros: todo se lee por funciones de la base.
const MENU_CLIENTE: Grupo[] = [
  { items: [{ href: '/cliente', label: 'Inicio' }] },
  {
    titulo: 'Comercial',
    items: [
      { href: '/cliente/catalogo', label: 'Catálogo y precios' },
      { href: '/cliente/stock', label: 'Stock de la bodega' },
      { href: '/cliente/promociones', label: 'Promociones' },
      { href: '/cliente/apoyo', label: 'Apoyo comercial' },
      { href: '/cliente/material', label: 'Material' },
    ],
  },
  {
    titulo: 'Compras',
    items: [
      { href: '/cliente/pedidos/nuevo', label: 'Hacer pedido' },
      { href: '/cliente/pedidos', label: 'Mis pedidos' },
      { href: '/cliente/compras', label: 'Mis compras' },
    ],
  },
];

export default async function ClienteLayout({ children }: { children: React.ReactNode }) {
  const { perfil, cliente } = await sesionCliente();
  return (
    <div className="min-h-screen">
      <Nav grupos={MENU_CLIENTE} nombre={perfil.nombre} sub={cliente.nombre_fantasia || cliente.razon_social} salir={salir} inicio="/cliente" cuenta="/cliente/cuenta" />
      <main className="mx-auto min-w-0 max-w-screen-2xl p-4 sm:p-6 lg:p-8">{children}</main>
    </div>
  );
}
