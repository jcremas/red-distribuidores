import Link from 'next/link';
import { POR_PAGINA, numeroPagina, rangoPagina } from '@/lib/paginacion';
import { Paginador, armarUrl } from '@/components/svi/lista';
import { sesionInterna } from '@/lib/auth';
import { fecha, hoy, pesos } from '@/lib/format';
import { Aviso, Campo, Card, Tabla, Vacio, PageHeader } from '@/components/ui';
import { Enviar } from '@/components/client';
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

  return (
    <>
      <PageHeader sobre="Administración · Finanzas" titulo="Costos y gastos" sub="Confidencial: los distribuidores no ven esta información. Alimenta el margen y el ROI de Estadísticas." />
      <Aviso sp={sp} />
      <div className="grid gap-6 xl:grid-cols-2">
        <Card titulo="Costo por producto">
          <Tabla>
            <thead><tr><th>Producto</th><th className="num">Costo unit.</th><th className="num">Precio distrib. (base)</th><th className="num">Margen</th><th className="num">Markup</th><th></th></tr></thead>
            <tbody>
              {costos?.map((c) => {
                const b = base?.find((x) => x.producto_id === c.producto_id);
                const pd = Number(b?.precio_distribuidor ?? 0);
                const mg = c.costo && pd ? ((pd - c.costo) / pd) * 100 : null;
                return (
                  <tr key={c.producto_id} className={sp.p === c.producto_id ? 'bg-accent' : ''}>
                    <td>{c.nombre}<div className="font-mono text-xs text-muted-foreground">{c.sku}</div></td>
                    <td className="num">{c.costo ? pesos(c.costo) : <span className="text-warning-foreground">Sin cargar</span>}</td>
                    <td className="num">{pesos(b?.precio_distribuidor)}</td>
                    <td className={`num ${mg !== null && mg < 30 ? 'text-destructive' : ''}`}>{mg === null ? '—' : `${mg.toFixed(1)}%`}</td>
                    <td className="num">{c.costo && pd ? `${(((pd / c.costo) - 1) * 100).toFixed(0)}%` : '—'}</td>
                    <td><Link href={`?p=${c.producto_id}`} className="link text-xs">Editar costo</Link></td>
                  </tr>
                );
              })}
            </tbody>
          </Tabla>
        </Card>

        <Card titulo={sel ? `Composición del costo · ${sel.nombre}` : 'Composición del costo'}>
          {sel ? (
            <>
              {sug && (
                <div className="mb-3 rounded-lg border border-info/30 bg-info/10 px-3 py-2 text-sm text-info">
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
                  <div key={i} className="flex gap-2">
                    <input name="concepto" list="conceptos" defaultValue={c?.concepto ?? ''} placeholder="Concepto" className="input flex-1" />
                    <input name="importe" type="number" step="0.01" min={0} defaultValue={c?.importe ?? ''} placeholder="$ por unidad" className="input w-36 text-right" />
                  </div>
                ))}
                <div className="flex items-center justify-between pt-2">
                  <span className="text-sm">Costo actual: <b>{pesos(sel.costo)}</b> por unidad</span>
                  <Enviar>Guardar costo</Enviar>
                </div>
              </form>
              <p className="mt-2 text-xs text-muted-foreground">Si no tenés el detalle, cargá un solo renglón “Costo total”. Cada cambio queda fechado: las ventas anteriores conservan el costo de su momento.</p>
              {!!hist?.length && (
                <div className="mt-4 border-t border-border pt-3 text-sm">
                  <div className="mb-1 text-xs font-medium uppercase text-muted-foreground">Historial de cambios</div>
                  {hist.map((h, i) => {
                    const previo = hist[i + 1];
                    const comps = (h.componentes ?? []) as { concepto: string; importe: number }[];
                    return (
                      <details key={h.id} className="border-b border-border py-1">
                        <summary className="flex cursor-pointer justify-between gap-3">
                          <span>{fecha(h.fecha)}</span>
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
            </>
          ) : <Vacio>Elegí un producto de la lista para cargar o editar su costo.</Vacio>}
        </Card>
      </div>

      <Card titulo={`Gastos comerciales (${nGastos ?? 0})`} className="mt-6">
        <form action={registrarGasto} className="mb-4 flex flex-wrap items-end gap-3">
          <Campo label="Fecha"><input type="date" name="fecha" defaultValue={hoy()} className="input" /></Campo>
          <Campo label="Distribuidor">
            <select name="distribuidor_id" className="input"><option value="">General (toda la red)</option>{ds?.map((d) => <option key={d.id} value={d.id}>{d.razon_social}</option>)}</select>
          </Campo>
          <Campo label="Tipo"><select name="categoria" className="input">{CATEGORIAS.map((c) => <option key={c} value={c}>{c.replace('_', ' ')}</option>)}</select></Campo>
          <Campo label="Descripción" className="min-w-52 flex-1"><input name="descripcion" className="input w-full" /></Campo>
          <Campo label="Importe *"><input name="importe" type="number" step="0.01" min={0.01} required className="input w-36" /></Campo>
          <Enviar variante="secundario">Agregar gasto</Enviar>
        </form>
        <Tabla>
          <thead><tr><th>Fecha</th><th>Distribuidor</th><th>Tipo</th><th>Descripción</th><th className="num">Importe</th><th></th></tr></thead>
          <tbody>
            {gastos?.map((g) => (
              <tr key={g.id}>
                <td>{fecha(g.fecha)}</td>
                <td>{g.distribuidores?.razon_social ?? <span className="text-muted-foreground">General</span>}</td>
                <td className="capitalize">{g.categoria.replace('_', ' ')}</td>
                <td>{g.descripcion}</td>
                <td className="num">{pesos(g.importe)}</td>
                <td><form action={borrarGasto}><input type="hidden" name="id" value={g.id} /><button className="text-xs text-muted-foreground hover:text-destructive">Borrar</button></form></td>
              </tr>
            ))}
          </tbody>
        </Tabla>
        {!gastos?.length && <Vacio>Sin gastos cargados.</Vacio>}
        <Paginador total={nGastos ?? 0} pagina={numeroPagina(sp.pagina)} porPagina={POR_PAGINA} href={(n) => armarUrl('/costos', { p: sp.p })({ pagina: n > 1 ? String(n) : undefined })} />
        <p className="mt-3 text-xs text-muted-foreground">Los gastos asignados a un distribuidor se restan en su ROI. Los generales se ven en el total de la red.</p>
      </Card>
    </>
  );
}
