import { redirect } from 'next/navigation';
import { sesionCliente } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { Shell, type Espacio, type Grupo } from '@/components/svi/shell';
import { buscarGlobal } from '../(app)/buscar';
import { productosTienda, type CartelCliente, type FichaCliente, type PrecioCliente } from '@/lib/portal';
import { BotonCarrito, CarritoProvider } from '@/components/tienda/carrito';

async function salir() {
  'use server';
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect('/login');
}

// Portal de los clientes de la red (vinotecas y restaurantes que le compran a un distribuidor).
// No ven precios de compra del distribuidor, costos ni datos de otros: todo se lee por funciones de la base.
const MENU_CLIENTE: Grupo[] = [
  { items: [{ href: '/cliente', label: 'Tienda' }, { href: '/cliente/pedidos', label: 'Mis pedidos' }, { href: '/cliente/resumen', label: 'Mi resumen' }] },
  {
    titulo: 'Comercial',
    items: [
      { href: '/cliente/stock', label: 'Stock de tu distribuidor' },
      { href: '/cliente/promociones', label: 'Promociones' },
      { href: '/cliente/apoyo', label: 'Apoyo comercial' },
      { href: '/cliente/material', label: 'Material' },
    ],
  },
  {
    titulo: 'Compras',
    items: [
      { href: '/cliente/pedidos/nuevo', label: 'Revisá y confirmá' },
      { href: '/cliente/compras', label: 'Mis compras' },
    ],
  },
];
const CON_CUENTA: Grupo = { titulo: 'Mi cuenta', items: [{ href: '/cliente/mi-cuenta', label: 'Mi cuenta con Descomunal' }] };

const espacios = (cuenta: boolean): Espacio[] => [{ id: 'cliente', titulo: 'Portal de clientes', corto: 'Portal', inicio: '/cliente', grupos: cuenta ? [...MENU_CLIENTE, CON_CUENTA] : MENU_CLIENTE, registrar: [],
  abajo: [{ href: '/cliente', label: 'Tienda', corto: 'Tienda' }, { href: '/cliente/pedidos', label: 'Mis pedidos', corto: 'Pedidos' }, { href: '/cliente/resumen', label: 'Mi resumen', corto: 'Resumen' }] }];

export default async function ClienteLayout({ children }: { children: React.ReactNode }) {
  const { supabase, perfil, cliente } = await sesionCliente();
  const [{ data }, { data: cuenta }, { data: carteles }, { data: fichas }] = await Promise.all([supabase.rpc('precios_cliente'), supabase.rpc('mi_cuenta_directa'), supabase.rpc('carteles_cliente'), supabase.rpc('ficha_productos_cliente')]);
  const productos = productosTienda(data as PrecioCliente[] | null, carteles as CartelCliente[] | null, fichas as FichaCliente[] | null);
  return (
    <CarritoProvider clienteId={cliente.cliente_id} productos={productos} enCuenta>
      <Shell espacios={espacios(!!cuenta)} nombre={perfil.nombre} sub={cliente.nombre_fantasia || cliente.razon_social} salir={salir} buscar={buscarGlobal} cuenta="/cliente/cuenta" extra={<BotonCarrito />}>
        {children}
      </Shell>
    </CarritoProvider>
  );
}
