import Link from 'next/link';
import { Plus } from 'lucide-react';
import { sesionBodega } from '@/lib/auth';
import { et, fecha, litros } from '@/lib/format';
import { Aviso } from '@/components/ui';
import { BOTON, Encabezado, Vacio } from '@/components/svi/pagina';
import { Insignia } from '@/components/svi/insignias';
import { tonoEstado } from '@/components/svi/tonos';
import { BarraLista, Chip, FilaTarjeta, ListaAdaptable, Paginador, armarUrl } from '@/components/svi/lista';
import { POR_PAGINA, numeroPagina, rangoPagina } from '@/lib/paginacion';
import { limpiarBusqueda, orIlike } from '@/lib/busqueda';

// Cortes (estilo Administración): búsqueda, chips por estado con conteo, tabla (PC) o tarjetas (celular).
// La planificación, el optimizador y la aprobación siguen en /bodega/cortes/[id].
type Sp = { ok?: string; error?: string; estado?: string; q?: string; pagina?: string };
type C = {
  id: string; codigo: string; nombre: string | null; estado: string; lotes_codigos: string | null; litros: number; prueba_fecha: string | null;
  prueba_puntaje: number | null; lote_id: string | null; lote_codigo: string | null; creado_por_nombre: string | null; created_at: string;
};
const ESTADOS = [['activos', 'En curso'], ['borrador', 'Borradores'], ['aprobado', 'Por ejecutar'], ['ejecutado', 'Ejecutados'], ['descartado', 'Descartados'], ['todos', 'Todos']] as const;

export default async function Cortes({ searchParams }: { searchParams: Promise<Sp> }) {
  const sp = await searchParams;
  const { supabase, enologo } = await sesionBodega();
  const estado = sp.estado ?? 'activos';
  // De a 50 por página: el estado y la búsqueda se filtran en la base, y cada chip cuenta en la base.
  const busca = limpiarBusqueda(sp.q);
  const pagina = numeroPagina(sp.pagina);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const filtrar = (q: any, e: string) => {
    if (busca) q = q.or(orIlike(['codigo', 'nombre', 'lotes_codigos', 'lote_codigo'], busca));
    if (e === 'activos') q = q.in('estado', ['borrador', 'aprobado']);
    else if (e !== 'todos') q = q.eq('estado', e);
    return q;
  };
  const [{ data, count }, ...conteos] = await Promise.all([
    filtrar(supabase.from('v_cortes').select('*', { count: 'exact' }), estado).order('created_at', { ascending: false }).order('id').range(...rangoPagina(pagina)),
    ...ESTADOS.map(([e]) => filtrar(supabase.from('v_cortes').select('id', { count: 'exact', head: true }), e)),
  ]);
  const cuenta = (e: string) => (conteos[ESTADOS.findIndex(([x]) => x === e)]?.count ?? 0) as number;
  const lista = (data ?? []) as C[];
  const total = (count ?? 0) as number;
  const base = { estado: sp.estado, q: sp.q, pagina: sp.pagina };
  const url = armarUrl('/bodega/cortes', base);

  return (
    <div className="font-svi">
      <Encabezado sobre="Bodega · Vino" titulo="Cortes"
        bajada="Planificá un corte antes de hacerlo: composición, análisis estimado, etiqueta y controles; el optimizador sugiere proporciones. El borrador no reserva vino: lo aprueba el jefe de enología (ahí se reservan los litros) y después se ejecuta."
        acciones={enologo ? <Link href="/bodega/cortes/nuevo" className={BOTON.primario}><Plus className="h-4 w-4" aria-hidden /> Planificar corte</Link> : undefined} />
      <Aviso sp={sp} />
      <BarraLista ruta="/bodega/cortes" params={base} q={sp.q} placeholder="Buscá por código, nombre o lote…"
        total={<>{total} {total === 1 ? 'corte' : 'cortes'}</>}
        chips={ESTADOS.map(([e, t]) => <Chip key={e} href={url({ estado: e === 'activos' || estado === e ? undefined : e, pagina: undefined })} activo={estado === e && e !== 'activos'}>{t} <span className="tabular-nums opacity-70">{cuenta(e)}</span></Chip>)} />
      <ListaAdaptable
        vacio={!lista.length ? <Vacio titulo={estado === 'activos' ? 'No hay cortes en curso' : 'No hay cortes con ese estado'} texto={enologo && estado === 'activos' ? 'Planificá uno con «Planificar corte» o desde la ficha de un lote.' : undefined} /> : undefined}
        tabla={
          <table className="w-full text-sm">
            <thead className="text-left text-[11px] uppercase tracking-[0.1em] text-muted-foreground">
              <tr className="border-b border-border"><th className="px-4 py-3">Corte</th><th className="px-4 py-3">Lotes</th><th className="px-4 py-3 text-right">Litros</th><th className="px-4 py-3">Prueba</th><th className="px-4 py-3">Lote resultante</th><th className="px-4 py-3">Planificó</th><th className="px-4 py-3">Estado</th></tr>
            </thead>
            <tbody className="divide-y divide-border">
              {lista.map((c) => (
                <tr key={c.id} className={c.estado === 'descartado' ? 'text-muted-foreground' : 'hover:bg-accent/40'}>
                  <td className="whitespace-nowrap px-4 py-3"><Link href={`/bodega/cortes/${c.id}`} className="font-medium text-primary hover:underline">{c.codigo}</Link>{c.nombre && <div className="text-xs text-muted-foreground">{c.nombre}</div>}</td>
                  <td className="px-4 py-3 text-xs">{c.lotes_codigos ?? '—'}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">{litros(c.litros)}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-xs">{c.prueba_fecha ? `${fecha(c.prueba_fecha)}${c.prueba_puntaje != null ? ` · ${c.prueba_puntaje} pts` : ''}` : '—'}</td>
                  <td className="whitespace-nowrap px-4 py-3">{c.lote_id && c.estado !== 'descartado' ? <Link href={`/bodega/lotes/${c.lote_id}`} className="text-primary hover:underline">{c.lote_codigo}</Link> : '—'}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-xs">{c.creado_por_nombre ?? '—'}<div className="text-muted-foreground">{fecha(c.created_at)}</div></td>
                  <td className="px-4 py-3"><Insignia tono={tonoEstado(c.estado)} punto>{c.estado === 'aprobado' ? 'Aprobado, por ejecutar' : et(c.estado)}</Insignia></td>
                </tr>
              ))}
            </tbody>
          </table>
        }
        tarjetas={lista.map((c) => (
          <li key={c.id}>
            <FilaTarjeta href={`/bodega/cortes/${c.id}`}
              titulo={<><span className="font-normal text-muted-foreground">{c.codigo}</span>{c.nombre ? ` · ${c.nombre}` : ''}</>}
              detalle={c.lotes_codigos ?? ''} estado={<Insignia tono={tonoEstado(c.estado)} punto>{c.estado === 'aprobado' ? 'Por ejecutar' : et(c.estado)}</Insignia>}
              cifra={litros(c.litros)} subcifra={fecha(c.created_at)} />
          </li>
        ))} />
      <Paginador total={total} pagina={pagina} porPagina={POR_PAGINA} href={(n) => url({ pagina: n > 1 ? String(n) : undefined })} />
    </div>
  );
}
