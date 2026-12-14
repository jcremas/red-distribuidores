import { redirect } from 'next/navigation';
import { sesion } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { Nav } from '@/components/Nav';
import { et } from '@/lib/format';

async function salir() {
  'use server';
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect('/login');
}

const MENU_INTERNO = [
  { href: '/', label: 'Panel' },
  { href: '/estadisticas', label: 'Estadísticas' },
  { href: '/crm', label: 'CRM' },
  { href: '/distribuidores', label: 'Distribuidores' },
  { href: '/stock', label: 'Stock en la red' },
  { href: '/pedidos', label: 'Pedidos' },
  { href: '/ventas', label: 'Ventas de distribuidores' },
  { href: '/cuenta-corriente', label: 'Cuenta corriente' },
  { href: '/clientes', label: 'Clientes' },
  { href: '/referidos', label: 'Referidos' },
  { href: '/conteos', label: 'Conteos y devoluciones' },
  { href: '/campanas', label: 'Campañas' },
  { href: '/listas', label: 'Listas de precios' },
  { href: '/productos', label: 'Productos' },
  { href: '/proveedores', label: 'Proveedores' },
  { href: '/depositos', label: 'Depósitos' },
  { href: '/insumos', label: 'Insumos y recetas' },
  { href: '/produccion', label: 'Producción' },
  { href: '/costos', label: 'Costos y gastos' },
  { href: '/competencia', label: 'Competencia' },
];

const MENU_DISTRIBUIDOR = [
  { href: '/', label: 'Inicio' },
  { href: '/estadisticas', label: 'Mis estadísticas' },
  { href: '/stock', label: 'Mi stock' },
  { href: '/ventas', label: 'Registrar ventas' },
  { href: '/pedidos', label: 'Mis pedidos' },
  { href: '/cuenta-corriente', label: 'Mi cuenta corriente' },
  { href: '/clientes', label: 'Mis clientes' },
  { href: '/referidos', label: 'Referidos' },
  { href: '/conteos', label: 'Conteo y devoluciones' },
  { href: '/listas', label: 'Lista de precios' },
  { href: '/campanas', label: 'Campañas vigentes' },
  { href: '/competencia', label: 'Precios competencia' },
];

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { perfil, interno, esDistribuidor, admin, supabase } = await sesion();

  if (!interno && !esDistribuidor) {
    return (
      <main className="flex min-h-screen items-center justify-center p-6">
        <div className="max-w-md rounded-xl border border-neutral-200 bg-white p-8 text-center">
          <h1 className="text-lg font-semibold">Tu usuario está pendiente de habilitación</h1>
          <p className="mt-2 text-sm text-neutral-600">
            Ingresaste como {perfil.email}. Un administrador tiene que asignarte un rol para que puedas usar la aplicación.
          </p>
          <form action={salir} className="mt-6">
            <button className="btn-sec">Salir</button>
          </form>
        </div>
      </main>
    );
  }

  let sub = et(perfil.rol);
  if (esDistribuidor) {
    const { data } = await supabase.from('distribuidores').select('razon_social').single();
    sub = data?.razon_social ?? 'Distribuidor';
  }
  const items = interno ? [...MENU_INTERNO, ...(admin ? [{ href: '/usuarios', label: 'Usuarios' }] : [])] : MENU_DISTRIBUIDOR;

  return (
    <div className="lg:flex">
      <Nav items={items} nombre={perfil.nombre} sub={sub} salir={salir} />
      <main className="min-w-0 flex-1 p-4 sm:p-6 lg:p-8">{children}</main>
    </div>
  );
}
