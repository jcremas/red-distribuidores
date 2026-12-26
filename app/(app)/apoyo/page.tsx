import { sesion } from '@/lib/auth';
import { Paginador, armarUrl, FormFiltros } from '@/components/svi/lista';
import { POR_PAGINA, numeroPagina, rangoPagina } from '@/lib/paginacion';
import { traerTodo } from '@/lib/traer-todo';
import { et, TIPOS_APOYO } from '@/lib/format';
import { Aviso } from '@/components/ui';
import { ListaSolicitudes, NuevaSolicitud, type Solicitud } from '@/components/apoyo';
import { Encabezado } from '@/components/svi/pagina';

const ESTADOS = ['nueva', 'en_curso', 'resuelta', 'rechazada'];

export default async function Apoyo({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; estado?: string; tipo?: string; d?: string; pagina?: string }> }) {
  const sp = await searchParams;
  const { supabase, interno, esDirecto } = await sesion();
  const estado = sp.estado ?? (interno ? 'abiertas' : '');
  const pagina = numeroPagina(sp.pagina);
  let q = supabase.from('solicitudes_apoyo').select('*, clientes(razon_social), distribuidores(razon_social)', { count: 'exact' }).order('numero', { ascending: false }).order('id').range(...rangoPagina(pagina));
  if (estado === 'abiertas') q = q.in('estado', ['nueva', 'en_curso']);
  else if (estado) q = q.eq('estado', estado);
  if (sp.tipo) q = q.eq('tipo', sp.tipo);
  if (interno && sp.d) q = q.eq('distribuidor_id', sp.d);
  const [{ data, count }, { data: ds }, { data: cls }] = await Promise.all([
    q,
    interno ? supabase.from('distribuidores').select('id,razon_social').eq('activo', true).order('razon_social') : Promise.resolve({ data: [] }),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    esDirecto ? Promise.resolve({ data: [] }) : traerTodo<any>(() => supabase.from('clientes').select('id,razon_social').eq('activo', true).order('razon_social').order('id')).then((data) => ({ data })),
  ]);

  return (
    <>
      <Encabezado sobre={interno ? 'Red · Ventas' : 'Comercial'}
        titulo="Apoyo comercial"
        bajada={
          interno
            ? 'Degustaciones, material POP, capacitaciones, fichas y muestras que piden distribuidores y clientes. Lo que cueste se registra como gasto comercial y entra en el ROI.'
            : 'Pedile a la bodega degustaciones, material POP, capacitación, fichas técnicas o muestras, para vos o para tus clientes'
        }
      />
      <Aviso sp={sp} />
      <FormFiltros>
        <select name="estado" defaultValue={estado} className="input">
          <option value="abiertas">Abiertas (nuevas y en curso)</option>
          <option value="">Todas</option>
          {ESTADOS.map((e) => <option key={e} value={e}>{et(e)}</option>)}
        </select>
        <select name="tipo" defaultValue={sp.tipo ?? ''} className="input">
          <option value="">Todos los tipos</option>
          {TIPOS_APOYO.map((t) => <option key={t} value={t}>{et(t)}</option>)}
        </select>
        {interno && (
          <select name="d" defaultValue={sp.d ?? ''} className="input">
            <option value="">Todos los distribuidores</option>
            {ds?.map((d) => <option key={d.id} value={d.id}>{d.razon_social}</option>)}
          </select>
        )}
        <button className="btn-sec">Filtrar</button>
      </FormFiltros>
      <div className="grid gap-6 xl:grid-cols-5">
        <div className="xl:col-span-3"><ListaSolicitudes solicitudes={(data ?? []) as Solicitud[]} base="/apoyo" conQuien={interno || !esDirecto} />
          <Paginador total={count ?? 0} pagina={pagina} porPagina={POR_PAGINA} href={(n) => armarUrl('/apoyo', { estado: sp.estado, tipo: sp.tipo, d: sp.d })({ pagina: n > 1 ? String(n) : undefined })} /></div>
        <div className="xl:col-span-2">
          <NuevaSolicitud
            titulo={interno ? 'Cargar una solicitud recibida por otro medio' : 'Pedir apoyo comercial'}
            distribuidores={interno ? (ds ?? []) : undefined}
            clientes={esDirecto ? undefined : (cls ?? [])}
          />
        </div>
      </div>
    </>
  );
}
