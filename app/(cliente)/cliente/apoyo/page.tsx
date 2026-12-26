import { sesionCliente } from '@/lib/auth';
import { traerTodo } from '@/lib/traer-todo';
import { Aviso, PageHeader } from '@/components/ui';
import { ListaSolicitudes, NuevaSolicitud, type Solicitud } from '@/components/apoyo';

export default async function ApoyoCliente({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const sp = await searchParams;
  const { supabase } = await sesionCliente();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const data = await traerTodo<any>(() => supabase.from('solicitudes_apoyo').select('*').order('numero', { ascending: false }).order('id'));
  return (
    <>
      <PageHeader sobre="Portal de clientes" titulo="Apoyo comercial" sub="Pedile a la bodega degustaciones, material POP, capacitación, fichas técnicas o muestras" />
      <Aviso sp={sp} />
      <div className="grid gap-6 xl:grid-cols-5">
        <div className="xl:col-span-2"><NuevaSolicitud /></div>
        <div className="xl:col-span-3"><ListaSolicitudes solicitudes={(data ?? []) as Solicitud[]} base="/cliente/apoyo" /></div>
      </div>
    </>
  );
}
