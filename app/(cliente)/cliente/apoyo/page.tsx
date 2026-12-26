import { sesionCliente } from '@/lib/auth';
import { traerTodo } from '@/lib/traer-todo';
import { Aviso } from '@/components/ui';
import { ListaSolicitudes, NuevaSolicitud, type Solicitud } from '@/components/apoyo';
import { Encabezado } from '@/components/svi/pagina';

export default async function ApoyoCliente({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const sp = await searchParams;
  const { supabase } = await sesionCliente();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const data = await traerTodo<any>(() => supabase.from('solicitudes_apoyo').select('*').order('numero', { ascending: false }).order('id'));
  return (
    <>
      <Encabezado sobre="Portal de clientes" titulo="Apoyo comercial" bajada="Pedile a la bodega degustaciones, material POP, capacitación, fichas técnicas o muestras" />
      <Aviso sp={sp} />
      <div className="grid gap-6 xl:grid-cols-5">
        <div className="xl:col-span-2"><NuevaSolicitud /></div>
        <div className="xl:col-span-3"><ListaSolicitudes solicitudes={(data ?? []) as Solicitud[]} base="/cliente/apoyo" /></div>
      </div>
    </>
  );
}
