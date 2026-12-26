import Link from 'next/link';
import { POR_PAGINA, numeroPagina, rangoPagina } from '@/lib/paginacion';
import { FilaTarjeta, ListaAdaptable, Paginador, armarUrl } from '@/components/svi/lista';
import { sesionInterna } from '@/lib/auth';
import { fecha, hoy, pesos } from '@/lib/format';
import { Aviso } from '@/components/ui';
import { Encabezado, Panel, Vacio } from '@/components/svi/pagina';
import { Kpi } from '@/components/svi/kpi';
import { Insignia } from '@/components/svi/insignias';
import { EnviarSvi } from '@/components/svi/enviar';
import { Campo, Hoja } from '@/components/svi/hoja';

const caja = 'h-11 w-full rounded-lg border border-border bg-card px-3 text-sm text-foreground md:h-9';
import { borrarGasto, guardarComponentes, registrarGasto } from '../acciones';

const CATEGORIAS = ['degustacion', 'material_pop', 'muestras', 'flete', 'viaje', 'comision', 'publicidad', 'evento', 'otro'];
const SUGERIDOS = ['Vino', 'Botella', 'Corcho / tapa', 'Etiqueta y cápsula', 'Caja (prorrateo)', 'Fraccionamiento', 'Flete a depósito', 'Impuestos internos'];

export default async function Costos({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; p?: string; pagina?: string }> }) {
  const sp = await searchParams;
  const { supabase } = await sesionInterna();
  const [{ data: costos }, { data: base }, { data: comps }, { data: hist }, { data: gastos, count: nGastos }, { data: ds }] = await Promise.all([
    supabase.from('v_costos').select('*').order('marca').order('nombre'),
    supabase.from('v_precios_mercado').select('producto_id, precio_distribuidor, precio_sugerido_publico'),
    sp.p ? supabase.from('costo_componentes').select('*').eq('producto_id', sp.p).order('orden') : Promise.resolve({ data: [] }),
    sp.p ? supabase.from('historial_costos_productos').select('*').eq('producto_id', sp.p).order('fecha', { ascending: false }).limit(12) : Promise.resolve({ data: [] }),
    supabase.from('gastos_comerciales').select('*, distribuidores(razon_social)', { count: 'exact' }).order('fecha', { ascending: false }).order('id').range(...rangoPagina(numeroPagina(sp.pagina))),
    supabase.from('distribuidores').select('id,razon_social').order('razon_social'),
  ]);
  const sel = costos?.find((c) => c.producto_id === sp.p);
  // Costo del vino según el último embotellado del producto (bodega, 0043): solo sugerencia
  const { data: vinoSug } = sel ? await supabase.rpc('costo_vino_sugerido', { p_producto: sel.producto_id }) : { data: null };
  const sug = vinoSug as { codigo: string; fecha: string; lote: string; botellas: number; costo_litro: number; costo_botella: number; incompleto: boolean } | null;
  const filasComp = [...(comps ?? []), ...Array.from({ length: Math.max(3, 8 - (comps?.length ?? 0)) }, () => null)];

  const url = armarUrl('/costos', { p: sp.p, pagina: sp.pagina });
  const margenDe = (c: { producto_id: string; costo: number | null }) => {
    const b = base?.find((x) => x.producto_id === c.producto_id);
    const pd = Number(b?.precio_distribuidor ?? 0);
    return { b, pd, mg: c.costo && pd ? ((pd - c.costo) / pd) * 100 : null, mk: c.costo && pd ? ((pd / c.costo) - 1) * 100 : null };
  };
  const sinCosto = (costos ?? []).filter((c) => !c.costo).length;
  const bajos = (costos ?? []).filter((c) => { const m = margenDe(c).mg; return m !== null && m < 30; }).length;

  return (
    <div className="font-svi">
      <Encabezado sobre="Administración · Finanzas" titulo="Costos y gastos" bajada="Confidencial: los distribuidores no ven esta información. Alimenta el margen y el ROI de Estadísticas." />
      <Aviso sp={sp} />
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-3">
        <Kpi etiqueta="Productos" valor={String(costos?.length ?? 0)} />
        <Kpi etiqueta="Sin costo cargado" valor={String(sinCosto)} tono={sinCosto ? 'alerta' : 'ok'} orden={1} />
        <Kpi etiqueta="Margen menor a 30 %" valor={String(bajos)} tono={bajos ? 'peligro' : 'ok'} detalle="Sobre el precio base del distribuidor" orden={2} />
      </div>

      <section>
        <h2 className="mb-2 text-[15px] font-semibold">Costo por producto</h2>
        <ListaAdaptable
          vacio={costos?.length ? undefined : <Vacio titulo="Sin productos" />}
          tabla={
            <table className="tabla w-full text-sm">
              <thead><tr><th>Producto</th><th className="num">Costo unit.</th><th className="num">Precio distrib. (base)</th><th className="num">Margen</th><th className="num">Markup</th><th></th></tr></thead>
              <tbody>
                {costos?.map((c) => {
                  const { b, mg, mk } = margenDe(c);
                  return (
                    <tr key={c.producto_id} className={sp.p === c.producto_id ? 'bg-accent' : ''}>
                      <td>{c.nombre}<div className="font-mono text-xs text-muted-foreground">{c.sku}</div></td>
                      <td className="num">{c.costo ? pesos(c.costo) : <span className="text-warning-foreground">Sin cargar</span>}</td>
                      <td className="num">{pesos(b?.precio_distribuidor)}</td>
                      <td className={`num ${mg !== null && mg < 30 ? 'text-destructive' : ''}`}>{mg === null ? '—' : `${mg.toFixed(1)}%`}</td>
                      <td className="num">{mk === null ? '—' : `${mk.toFixed(0)}%`}</td>
                      <td><Link href={url({ p: c.producto_id })} className="link text-xs">Editar costo</Link></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          }
          tarjetas={(costos ?? []).map((c) => {
            const { b, mg } = margenDe(c);
            return (
              <FilaTarjeta key={c.producto_id} href={url({ p: c.producto_id })} activa={sp.p === c.producto_id}
                titulo={c.nombre}
                detalle={`${c.sku} · base ${pesos(b?.precio_distribuidor)}`}
                estado={c.costo ? (mg !== null ? <Insignia tono={mg < 30 ? 'peligro' : 'neutro'}>Margen {mg.toFixed(1)}%</Insignia> : undefined) : <Insignia tono="alerta">Sin costo</Insignia>}
                cifra={c.costo ? pesos(c.costo) : '—'} />
            );
          })} />
      </section>

      {sel && (
        <Hoja cerrar={url({ p: undefined })} sobre="Costo por producto" titulo={`Composición del costo · ${sel.nombre}`}
          bajada={`Costo actual: ${pesos(sel.costo)} por unidad`}>
          {sug && (
            <div className="mb-4 rounded-lg border border-info/30 bg-info/10 px-3 py-2 text-sm text-info">
              <b>Sugerencia para el renglón “Vino”:</b> {pesos(sug.costo_botella)} por botella ({pesos(sug.costo_litro)}/L), según el embotellado{' '}
              <Link href="/bodega/costos?tab=embotellados" className="link">{sug.codigo}</Link> del {fecha(sug.fecha)} (lote {sug.lote}).
              {sug.incompleto && <span className="text-warning-foreground"> Ojo: al lote le falta algún precio, el costo está incompleto.</span>}
              <span className="block text-xs text-info">Es el costo del vino en bodega (origen, insumos enológicos, elaboración, guarda y financiero). Los insumos secos van en sus propios renglones.</span>
            </div>
          )}
          <form action={guardarComponentes} className="space-y-2">
            <input type="hidden" name="producto_id" value={sel.producto_id} />
            <datalist id="conceptos">{SUGERIDOS.map((s) => <option key={s} value={s} />)}</datalist>
            {filasComp.map((c, i) => (
              <div key={i} className="grid grid-cols-[1fr_9rem] gap-2">
                <input name="concepto" list="conceptos" defaultValue={c?.concepto ?? ''} placeholder="Concepto" aria-label={`Concepto ${i + 1}`} className={caja} />
                <input name="importe" type="number" step="0.01" min={0} defaultValue={c?.importe ?? ''} placeholder="$ por unidad" inputMode="decimal" aria-label={`Importe ${i + 1}`} className={`${caja} text-right`} />
              </div>
            ))}
            <div className="pt-2"><EnviarSvi>Guardar costo</EnviarSvi></div>
          </form>
          <p className="mt-2 text-xs text-muted-foreground">Si no tenés el detalle, cargá un solo renglón “Costo total”. Cada cambio queda fechado: las ventas anteriores conservan el costo de su momento.</p>
          {!!hist?.length && (
            <div className="mt-4 border-t border-border pt-3 text-sm">
              <div className="mb-1 text-[11px] font-medium uppercase tracking-[0.1em] text-muted-foreground">Historial de cambios</div>
              {hist.map((h, i) => {
                const previo = hist[i + 1];
                const comps = (h.componentes ?? []) as { concepto: string; importe: number }[];
                return (
                  <details key={h.id} className="border-b border-border py-1.5">
                    <summary className="flex min-h-[36px] cursor-pointer items-center justify-between gap-3">
                      <span className="tabular-nums">{fecha(h.fecha)}</span>
                      <span className="tabular-nums">
                        {pesos(h.costo)}
                        {previo && Number(previo.costo) > 0 && <span className="ml-2 text-xs text-muted-foreground">{((Number(h.costo) / Number(previo.costo) - 1) * 100).toFixed(1)}%</span>}
                      </span>
                    </summary>
                    <ul className="mt-1 space-y-0.5 pl-3 text-xs text-muted-foreground">
                      {comps.map((c, j) => <li key={j} className="flex justify-between"><span>{c.concepto}</span><span className="tabular-nums">{pesos(c.importe)}</span></li>)}
                      {!comps.length && <li>Sin componentes</li>}
                    </ul>
                  </details>
                );
              })}
              <p className="mt-1 text-xs text-muted-foreground">Tocá un cambio para ver cómo estaba compuesto el costo.</p>
            </div>
          )}
        </Hoja>
      )}

      <Panel titulo={`Gastos comerciales (${nGastos ?? 0})`} className="mt-6"
        bajada="Los gastos asignados a un distribuidor se restan en su ROI. Los generales se ven en el total de la red.">
        <form action={registrarGasto} className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 lg:items-end">
          <Campo etiqueta="Fecha"><input type="date" name="fecha" defaultValue={hoy()} className={caja} /></Campo>
          <Campo etiqueta="Distribuidor">
            <select name="distribuidor_id" className={caja}><option value="">General (toda la red)</option>{ds?.map((d) => <option key={d.id} value={d.id}>{d.razon_social}</option>)}</select>
          </Campo>
          <Campo etiqueta="Tipo"><select name="categoria" className={caja}>{CATEGORIAS.map((c) => <option key={c} value={c}>{c.replace('_', ' ')}</option>)}</select></Campo>
          <Campo etiqueta="Descripción"><input name="descripcion" className={caja} /></Campo>
          <Campo etiqueta="Importe *"><input name="importe" type="number" step="0.01" min={0.01} required inputMode="decimal" className={caja} /></Campo>
          <div><EnviarSvi variante="borde">Agregar gasto</EnviarSvi></div>
        </form>
        {gastos?.length ? (
          <ul className="-mx-5 divide-y divide-border border-y border-border">
            {gastos.map((g) => (
              <li key={g.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-5 py-2.5 text-sm">
                <span className="min-w-0 flex-1">
                  <span className="block">{g.descripcion || <span className="capitalize">{g.categoria.replace('_', ' ')}</span>}</span>
                  <span className="block text-xs text-muted-foreground"><span className="tabular-nums">{fecha(g.fecha)}</span> · {g.distribuidores?.razon_social ?? 'General'} · <span className="capitalize">{g.categoria.replace('_', ' ')}</span></span>
                </span>
                <span className="font-medium tabular-nums">{pesos(g.importe)}</span>
                <form action={borrarGasto}><input type="hidden" name="id" value={g.id} /><button className="min-h-[44px] text-xs text-muted-foreground hover:text-destructive md:min-h-0">Borrar</button></form>
              </li>
            ))}
          </ul>
        ) : <Vacio titulo="Sin gastos cargados" />}
        <Paginador total={nGastos ?? 0} pagina={numeroPagina(sp.pagina)} porPagina={POR_PAGINA} href={(n) => armarUrl('/costos', { p: sp.p })({ pagina: n > 1 ? String(n) : undefined })} />
      </Panel>
    </div>
  );
}
