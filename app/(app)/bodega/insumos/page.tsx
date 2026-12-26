import Link from 'next/link';
import { Paginador } from '@/components/svi/lista';
import { POR_PAGINA, numeroPagina, rangoPagina } from '@/lib/paginacion';
import { traerTodo } from '@/lib/traer-todo';
import { sesionBodega } from '@/lib/auth';
import { fecha, hoy, nf } from '@/lib/format';
import { Aviso, BotonLink, Vacio } from '@/components/ui';
import { Enviar } from '@/components/client';
import { anularUsoInsumo, registrarUsoInsumo } from '../acciones';
import { Encabezado, Panel } from '@/components/svi/pagina';
import { TablaApilada } from '@/components/svi/tabla-apilada';
import { Campo } from '@/components/svi/hoja';

type InsumoBodega = { id: string; codigo: string; nombre: string; unidad: string; categoria: string; stock: number | null };

const cant = (n: number | string | null | undefined) => (n == null ? '—' : nf(Number(n), { maximumFractionDigits: 3 }));

export default async function InsumosBodega({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; lote?: string; pagina?: string }> }) {
  const sp = await searchParams;
  const { supabase, operaBodega, enologo, interno } = await sesionBodega();
  const pagina = numeroPagina(sp.pagina);
  const [{ data: ins }, { data: usos, count: totalUsos }, { data: lotes }] = await Promise.all([
    supabase.rpc('insumos_bodega'),
    supabase.from('usos_insumo_bodega').select('id,numero,fecha,lote_id,movimiento_id,insumo_nombre,unidad,cantidad,notas,anulado,motivo_anulacion', { count: 'exact' })
      .order('fecha', { ascending: false }).order('numero', { ascending: false }).order('id').range(...rangoPagina(pagina)),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    traerTodo<any>(() => supabase.from('v_lotes').select('id,codigo,nombre,litros').gt('litros', 0).order('codigo').order('id')).then((data) => ({ data })),
  ]);
  const insumos = (ins ?? []) as InsumoBodega[];
  const loteIds = [...new Set((usos ?? []).map((u) => u.lote_id))];
  const { data: lotesUsos } = loteIds.length ? await supabase.from('lotes_vino').select('id,codigo,nombre').in('id', loteIds) : { data: [] };
  const lote = new Map((lotesUsos ?? []).map((l) => [l.id, l]));
  const sinStock = insumos.length > 0 && insumos.every((i) => i.stock == null);

  return (
    <>
      <Encabezado sobre="Bodega · Gestión"
        titulo="Insumos de bodega"
        bajada="Insumos enológicos (levaduras, SO₂, taninos, clarificantes…). Cada uso se registra en un lote: descuenta el stock del depósito de bodega y suma al costo del lote. Los insumos secos (botella, tapón, etiqueta, caja) están en la Red."
        acciones={interno && <BotonLink href="/insumos?ambito=bodega" variante="secundario">Alta y costos de insumos</BotonLink>}
      />
      <Aviso sp={sp} />
      {sinStock && (
        <p className="mb-4 rounded-lg border border-warning/40 bg-warning/15 px-4 py-3 text-sm text-warning-foreground">
          No hay un depósito de insumos de bodega elegido: los usos se registran pero no descuentan stock.
          {interno && <> Elegilo en <Link href="/bodega/costos?tab=config" className="link">Costos → Configuración</Link>.</>}
        </p>
      )}

      <div className="grid gap-6 xl:grid-cols-3">
        <Panel titulo="Insumos y stock" className="xl:col-span-2">
          {!insumos.length ? (
            <Vacio>No hay insumos de bodega. {interno ? 'Se dan de alta en Insumos con una categoría de bodega.' : 'Los da de alta la administración.'}</Vacio>
          ) : (
            <TablaApilada>
              <thead><tr><th>Código</th><th>Insumo</th><th>Categoría</th><th className="text-right">Stock</th></tr></thead>
              <tbody>
                {insumos.map((i) => (
                  <tr key={i.id}>
                    <td className="text-xs text-muted-foreground">{i.codigo}</td>
                    <td>{i.nombre}</td>
                    <td>{i.categoria}</td>
                    <td className={`text-right tabular-nums ${i.stock != null && Number(i.stock) <= 0 ? 'text-destructive' : ''}`}>{i.stock == null ? '—' : `${cant(i.stock)} ${i.unidad}`}</td>
                  </tr>
                ))}
              </tbody>
            </TablaApilada>
          )}
        </Panel>

        {operaBodega && (
          <Panel titulo="Registrar un uso">
            <form action={registrarUsoInsumo} className="space-y-3">
              <input type="hidden" name="volver" value={sp.lote ? `/bodega/lotes/${sp.lote}` : '/bodega/insumos'} />
              <Campo etiqueta="Lote *">
                <select name="lote_id" required defaultValue={sp.lote ?? ''} className="input w-full">
                  <option value="">Elegí…</option>
                  {(lotes ?? []).map((l) => <option key={l.id} value={l.id}>{l.codigo}{l.nombre ? ` · ${l.nombre}` : ''}</option>)}
                </select>
              </Campo>
              <Campo etiqueta="Insumo *">
                <select name="insumo_id" required className="input w-full">
                  <option value="">Elegí…</option>
                  {insumos.map((i) => <option key={i.id} value={i.id}>{i.nombre} ({i.unidad})</option>)}
                </select>
              </Campo>
              <div className="grid grid-cols-2 gap-3">
                <Campo etiqueta="Cantidad *"><input name="cantidad" type="number" step="any" min={0} required className="input w-full" /></Campo>
                <Campo etiqueta="Fecha"><input name="fecha" type="date" defaultValue={hoy()} max={hoy()} className="input w-full" /></Campo>
              </div>
              <Campo etiqueta="Notas"><input name="notas" className="input w-full" placeholder="Dosis, motivo…" /></Campo>
              <Enviar>Registrar uso</Enviar>
              <p className="text-xs text-muted-foreground">Si el insumo va con un tratamiento, cargalo directamente en el movimiento de tratamiento.</p>
            </form>
          </Panel>
        )}
      </div>

      <Panel titulo={`Usos registrados (${totalUsos ?? 0})`} className="mt-6">
        {!usos?.length ? <Vacio>Todavía no se registraron usos.</Vacio> : (
          <TablaApilada>
            <thead><tr><th>Nº</th><th>Fecha</th><th>Lote</th><th>Insumo</th><th className="text-right">Cantidad</th><th>Notas</th><th></th></tr></thead>
            <tbody>
              {usos.map((u) => {
                const l = lote.get(u.lote_id);
                return (
                  <tr key={u.id} className={u.anulado ? 'text-muted-foreground line-through' : ''}>
                    <td>{u.numero}</td>
                    <td>{fecha(u.fecha)}</td>
                    <td>{l ? <Link href={`/bodega/lotes/${u.lote_id}`} className="link">{l.codigo}</Link> : '—'}</td>
                    <td>{u.insumo_nombre}{u.movimiento_id && <span className="ml-1 text-xs text-muted-foreground">(tratamiento)</span>}</td>
                    <td className="text-right tabular-nums">{cant(u.cantidad)} {u.unidad}</td>
                    <td className="text-xs">{u.anulado ? `Anulado: ${u.motivo_anulacion}` : u.notas}</td>
                    <td>
                      {enologo && !u.anulado && (
                        <form action={anularUsoInsumo} className="flex gap-1">
                          <input type="hidden" name="id" value={u.id} />
                          <input name="motivo" required placeholder="Motivo" className="input w-28 py-0.5 text-xs" />
                          <Enviar variante="secundario">Anular</Enviar>
                        </form>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </TablaApilada>
        )}
      </Panel>
      <Paginador total={totalUsos ?? 0} pagina={pagina} porPagina={POR_PAGINA} href={(n) => `/bodega/insumos?${new URLSearchParams({ ...(sp.lote ? { lote: sp.lote } : {}), ...(n > 1 ? { pagina: String(n) } : {}) })}`} />
    </>
  );
}
