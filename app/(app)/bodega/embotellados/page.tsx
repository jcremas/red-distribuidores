import Link from 'next/link';
import { Plus } from 'lucide-react';
import { sesionBodega } from '@/lib/auth';
import { et, fecha, litros, numero } from '@/lib/format';
import { Aviso } from '@/components/ui';
import { BOTON, Encabezado, Vacio } from '@/components/svi/pagina';
import { Insignia } from '@/components/svi/insignias';
import { tonoEstado } from '@/components/svi/tonos';
import { BarraLista, Chip, FilaTarjeta, ListaAdaptable, Paginador, armarUrl } from '@/components/svi/lista';
import { POR_PAGINA, numeroPagina, rangoPagina } from '@/lib/paginacion';
import { limpiarBusqueda, orIlike } from '@/lib/busqueda';

// Embotellado (estilo Administración): búsqueda, chips por estado, tabla (PC) o tarjetas (celular).
// Controles, registro y trazabilidad siguen en /bodega/embotellados/[id].
type Sp = { ok?: string; error?: string; estado?: string; q?: string; pagina?: string };
type E = {
  id: string; codigo: string; lote_etiqueta: string | null; fecha: string | null; fecha_plan: string | null; lote_id: string; lote_codigo: string; lote_nombre: string | null;
  producto_nombre: string; formato_ml: number; botellas: number | null; botellas_plan: number; litros_usados: number | null; litros_vasijas: number; merma_l: number | null;
  deposito_nombre: string; estado: string;
};
const ESTADOS = [['activos', 'Planificados y embotellados'], ['planificado', 'Planificados'], ['embotellado', 'Embotellados'], ['anulado', 'Anulados'], ['todos', 'Todos']] as const;

export default async function Embotellados({ searchParams }: { searchParams: Promise<Sp> }) {
  const sp = await searchParams;
  const { supabase, interno } = await sesionBodega();
  const estado = sp.estado ?? 'activos';
  // De a 50 por página: el estado y la búsqueda se filtran en la base, y cada chip cuenta en la base.
  const busca = limpiarBusqueda(sp.q);
  const pagina = numeroPagina(sp.pagina);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const filtrar = (q: any, e: string) => {
    if (busca) q = q.or(orIlike(['codigo', 'lote_etiqueta', 'lote_codigo', 'lote_nombre', 'producto_nombre'], busca));
    if (e === 'activos') q = q.neq('estado', 'anulado');
    else if (e !== 'todos') q = q.eq('estado', e);
    return q;
  };
  const [{ data, count }, ...conteos] = await Promise.all([
    filtrar(supabase.from('v_embotellados').select('*', { count: 'exact' }), estado).order('created_at', { ascending: false }).order('id').range(...rangoPagina(pagina)),
    ...ESTADOS.map(([e]) => filtrar(supabase.from('v_embotellados').select('id', { count: 'exact', head: true }), e)),
  ]);
  const cuenta = (e: string) => (conteos[ESTADOS.findIndex(([x]) => x === e)]?.count ?? 0) as number;
  const lista = (data ?? []) as E[];
  const total = (count ?? 0) as number;
  const base = { estado: sp.estado, q: sp.q, pagina: sp.pagina };
  const url = armarUrl('/bodega/embotellados', base);
  const botellas = (e: E) => numero(e.botellas ?? e.botellas_plan);

  return (
    <div className="font-svi">
      <Encabezado sobre="Bodega · Vino" titulo="Embotellado"
        bajada="Une el vino de la bodega con el producto de la Red: salen los litros de las vasijas, se descuentan los insumos y entran las botellas al depósito. Cada embotellado tiene su lote de botella para seguirlo hasta la uva."
        acciones={interno ? <Link href="/bodega/embotellados/nuevo" className={BOTON.primario}><Plus className="h-4 w-4" aria-hidden /> Planificar embotellado</Link> : undefined} />
      <Aviso sp={sp} />
      <BarraLista ruta="/bodega/embotellados" params={base} q={sp.q} placeholder="Buscá por lote de botella, lote de vino o producto…"
        total={<>{total} {total === 1 ? 'embotellado' : 'embotellados'}</>}
        chips={ESTADOS.map(([e, t]) => <Chip key={e} href={url({ estado: e === 'activos' || estado === e ? undefined : e, pagina: undefined })} activo={estado === e && e !== 'activos'}>{t} <span className="tabular-nums opacity-70">{cuenta(e)}</span></Chip>)} />
      <ListaAdaptable
        vacio={!lista.length ? <Vacio titulo="No hay embotellados" texto={interno && !cuenta('todos') ? 'Planificá el primero desde un lote listo para embotellar.' : undefined} /> : undefined}
        tabla={
          <table className="w-full text-sm">
            <thead className="text-left text-[11px] uppercase tracking-[0.1em] text-muted-foreground">
              <tr className="border-b border-border"><th className="px-4 py-3">Lote de botella</th><th className="px-4 py-3">Fecha</th><th className="px-4 py-3">Lote de vino</th><th className="px-4 py-3">Producto</th><th className="px-4 py-3 text-right">Botellas</th><th className="px-4 py-3 text-right">Litros</th><th className="px-4 py-3 text-right">Merma</th><th className="px-4 py-3">Depósito</th><th className="px-4 py-3">Estado</th></tr>
            </thead>
            <tbody className="divide-y divide-border">
              {lista.map((e) => (
                <tr key={e.id} className={e.estado === 'anulado' ? 'text-muted-foreground' : 'hover:bg-accent/40'}>
                  <td className="whitespace-nowrap px-4 py-3"><Link href={`/bodega/embotellados/${e.id}`} className="font-medium text-primary hover:underline">{e.codigo}</Link>{e.lote_etiqueta && <div className="text-xs text-muted-foreground">Etiqueta: {e.lote_etiqueta}</div>}</td>
                  <td className="whitespace-nowrap px-4 py-3 tabular-nums">{fecha(e.fecha ?? e.fecha_plan)}{!e.fecha && <div className="text-xs text-muted-foreground">previsto</div>}</td>
                  <td className="whitespace-nowrap px-4 py-3"><Link href={`/bodega/lotes/${e.lote_id}`} className="text-primary hover:underline">{e.lote_codigo}</Link>{e.lote_nombre && <div className="text-xs text-muted-foreground">{e.lote_nombre}</div>}</td>
                  <td className="px-4 py-3">{e.producto_nombre}<div className="text-xs text-muted-foreground">{e.formato_ml} ml</div></td>
                  <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">{botellas(e)}{!e.botellas && <div className="text-xs text-muted-foreground">previstas</div>}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">{litros(e.litros_usados ?? e.litros_vasijas)}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">{e.merma_l != null ? litros(e.merma_l) : '—'}</td>
                  <td className="px-4 py-3">{e.deposito_nombre}</td>
                  <td className="px-4 py-3"><Insignia tono={tonoEstado(e.estado)} punto>{et(e.estado)}</Insignia></td>
                </tr>
              ))}
            </tbody>
          </table>
        }
        tarjetas={lista.map((e) => (
          <li key={e.id}>
            <FilaTarjeta href={`/bodega/embotellados/${e.id}`}
              titulo={<><span className="font-normal text-muted-foreground">{e.codigo} · </span>{e.producto_nombre}</>}
              detalle={`Vino ${e.lote_codigo} · ${e.deposito_nombre}`} estado={<Insignia tono={tonoEstado(e.estado)} punto>{et(e.estado)}</Insignia>}
              cifra={`${botellas(e)} bot.`} subcifra={`${fecha(e.fecha ?? e.fecha_plan)}${e.fecha ? '' : ' (previsto)'}`} />
          </li>
        ))} />
      <Paginador total={total} pagina={pagina} porPagina={POR_PAGINA} href={(n) => url({ pagina: n > 1 ? String(n) : undefined })} />
    </div>
  );
}
