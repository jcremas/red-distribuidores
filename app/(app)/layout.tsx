import { ColaBodega, ContextoCola, RegistrarSW } from '@/components/sin-conexion';
import { redirect } from 'next/navigation';
import { sesion } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { Shell } from '@/components/svi/shell';
import { armarEspacios } from '@/lib/menus';
import { buscarGlobal } from './buscar';
import { alarmasCompras } from '@/lib/alarmas-compras';
import { et } from '@/lib/format';

async function salir() {
  'use server';
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect('/login');
}

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { supabase, user, perfil, interno, esDistribuidor, esDirecto, esCliente, distribuidor, admin, soloBodega, veBodega, enologo } = await sesion();
  // Los clientes de la red tienen su propio portal
  if (esCliente) redirect('/cliente');

  if (!interno && !esDistribuidor && !soloBodega) {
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
  if (esDistribuidor) sub = distribuidor?.razon_social ?? (esDirecto ? 'Cliente' : 'Distribuidor');
  const espacios = armarEspacios({ interno, admin, enologo, soloBodega, esDirecto });

  // Campana: alarmas de la red (v_alertas) y de la bodega (recomendaciones sin orden y órdenes vencidas)
  const [{ count: cRed }, { count: cRec }, { count: cOrd }, compras] = await Promise.all([
    interno || esDistribuidor ? supabase.from('v_alertas').select('*', { count: 'exact', head: true }) : Promise.resolve({ count: 0 }),
    veBodega ? supabase.from('v_recomendaciones').select('*', { count: 'exact', head: true }).eq('vigente', true).is('orden_id', null) : Promise.resolve({ count: 0 }),
    veBodega ? supabase.from('v_ordenes_trabajo').select('*', { count: 'exact', head: true }).eq('vencida', true).in('estado', ['pendiente', 'en_curso']) : Promise.resolve({ count: 0 }),
    alarmasCompras(supabase, { interno, admin, enologo, uid: user.id }),
  ]);
  const alarmas = { cantidad: (cRed ?? 0) + (cRec ?? 0) + (cOrd ?? 0) + compras.length, href: '/alarmas' };

  return (
    <Shell espacios={espacios} nombre={perfil.nombre} sub={sub} salir={salir} buscar={buscarGlobal} alarmas={alarmas}>
      {veBodega ? <ContextoCola uid={perfil.id}>{children}</ContextoCola> : children}
      {veBodega && (
        <>
          <ContextoCola uid={perfil.id}><ColaBodega uid={perfil.id} /></ContextoCola>
          <RegistrarSW />
        </>
      )}
    </Shell>
  );
}
