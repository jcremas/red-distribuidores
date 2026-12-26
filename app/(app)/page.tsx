import { redirect } from 'next/navigation';
import { traerTodo } from '@/lib/traer-todo';
import { sesion } from '@/lib/auth';
import { InicioRed } from '@/components/svi/inicio-red';
import { hoy } from '@/lib/format';

// Inicio de la Red: trae los datos; la vista está en components/svi/inicio-red.tsx.
export default async function Inicio() {
  const { supabase, interno, perfil, esDirecto, soloBodega } = await sesion();
  if (soloBodega) redirect('/bodega/inicio');
  const mes = hoy().slice(0, 7) + '-01';

  const [{ data: saldos }, { data: stock }, { data: alertas }, { data: mensual }, { data: campanas }] = await Promise.all([
    supabase.from('v_saldos').select('*').order('saldo', { ascending: false }),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    traerTodo<any>(() => supabase.from('v_stock_detalle').select('distribuidor_id,total,consignacion,valor_total,valor_consignacion,vendidas_30d').order('distribuidor_id').order('producto_id')).then((data) => ({ data })),
    supabase.from('v_alertas').select('*'),
    supabase.from('v_mensual').select('*').eq('mes', mes),
    supabase.from('campanas').select('id,nombre,descripcion,hasta').eq('audiencia', 'distribuidores').eq('activa', true).gte('hasta', hoy()).order('hasta'),
  ]);

  return <InicioRed interno={interno} nombre={perfil.nombre} esDirecto={esDirecto} saldos={saldos} stock={stock} alertas={alertas} mensual={mensual} campanas={campanas} />;
}
