import Link from 'next/link';
import { Paginador, armarUrl } from '@/components/svi/lista';
import { POR_PAGINA, numeroPagina, rangoPagina } from '@/lib/paginacion';
import { sesionInterna } from '@/lib/auth';
import { cant, fecha, hoy, pesos } from '@/lib/format';
import { Aviso, Vacio } from '@/components/ui';
import { Enviar } from '@/components/client';
import { anularProduccion, registrarProduccion } from '../acciones';
import { Encabezado, Panel } from '@/components/svi/pagina';
import { tonoEstado } from '@/components/svi/tonos';
import { Insignia } from '@/components/svi/insignias';
import { TablaApilada } from '@/components/svi/tabla-apilada';
import { Campo } from '@/components/svi/hoja';

export default async function Produccion({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; error?: string; deposito?: string; producto?: string; cantidad?: string; pagina?: string }>;
}) {
  const sp = await searchParams;
  const { supabase } = await sesionInterna();
  const pagina = numeroPagina(sp.pagina);
  const [{ data: deps }, { data: productos }, { data: prods, count: totalProds }, { data: insumos }] = await Promise.all([
    supabase.from('depositos').select('id,nombre,tipo').eq('activo', true).order('tipo', { ascending: false }).order('nombre'),
    supabase.from('productos').select('id,sku,nombre').eq('activo', true).order('nombre'),
    supabase.from('v_producciones').select('*', { count: 'exact' }).order('fecha', { ascending: false }).order('numero', { ascending: false }).order('id').range(...rangoPagina(pagina)),
    supabase.from('insumos').select('id,nombre,unidad').eq('activo', true).order('nombre'),
  ]);

  // Producciones que vienen de un embotellado de la bodega: se anulan desde allá
  const prodIds = (prods ?? []).map((p) => p.id);
  const { data: embs } = prodIds.length
    ? await supabase.from('embotellados').select('id,codigo,produccion_id').in('produccion_id', prodIds).eq('estado', 'embotellado')
    : { data: [] as { id: string; codigo: string; produccion_id: string }[] };
  const embDe = new Map((embs ?? []).map((x) => [x.produccion_id, x]));

  const cantidad = Number(sp.cantidad ?? 0);
  const paso2 = !!(sp.deposito && sp.producto && cantidad > 0);
  const [{ data: receta }, { data: stock }] = paso2
    ? await Promise.all([
        supabase.from('v_costo_recetas').select('*').eq('producto_id', sp.producto!).order('categoria').order('insumo'),
        supabase.from('v_stock_depositos').select('insumo_id,cantidad').eq('deposito_id', sp.deposito!).eq('clase', 'insumo'),
      ])
    : [{ data: [] }, { data: [] }];
  const hay = Object.fromEntries((stock ?? []).map((s) => [s.insumo_id, Number(s.cantidad)]));
  const dep = deps?.find((d) => d.id === sp.deposito);
  const prod = productos?.find((p) => p.id === sp.producto);
  const r3 = (n: number) => Math.round(n * 1000) / 1000;

  return (
    <>
      <Encabezado sobre="Administración · Abastecimiento" titulo="Producción" bajada="Fraccionamiento / fasón: consume insumos del depósito y suma el producto terminado ahí mismo" />
      <Aviso sp={sp} />

      <Panel titulo="Nueva producción" className="mb-6">
        <form className="grid gap-3 sm:grid-cols-4">
          <Campo etiqueta="Dónde se produce *">
            <select name="deposito" required defaultValue={sp.deposito ?? ''} className="input w-full">
              <option value="">Elegí…</option>
              {deps?.map((d) => <option key={d.id} value={d.id}>{d.nombre}</option>)}
            </select>
          </Campo>
          <Campo etiqueta="Producto *">
            <select name="producto" required defaultValue={sp.producto ?? ''} className="input w-full">
              <option value="">Elegí…</option>
              {productos?.map((p) => <option key={p.id} value={p.id}>{p.nombre} ({p.sku})</option>)}
            </select>
          </Campo>
          <Campo etiqueta="Unidades a producir *"><input name="cantidad" type="number" min={1} required defaultValue={sp.cantidad ?? ''} className="input w-full" /></Campo>
          <div className="flex items-end"><button className="btn-sec">{paso2 ? 'Recalcular insumos' : 'Calcular insumos según receta'}</button></div>
        </form>

        {paso2 && (
          <form action={registrarProduccion} className="mt-6 space-y-3 border-t border-border pt-4">
            <input type="hidden" name="deposito_id" value={sp.deposito} />
            <input type="hidden" name="producto_id" value={sp.producto} />
            <input type="hidden" name="cantidad" value={cantidad} />
            <p className="text-sm text-muted-foreground">
              <b>{cant(cantidad)} u. de {prod?.nombre}</b> en {dep?.nombre}. Insumos según la receta; corregí lo que realmente se usó (mermas, roturas). Dejá vacío para no consumir un insumo.
            </p>
            {receta?.length ? (
              <TablaApilada>
                <thead><tr><th>Insumo</th><th className="num">Receta × {cantidad}</th><th className="num">Hay en el depósito</th><th>Se usa</th><th className="num">Costo estimado</th></tr></thead>
                <tbody>
                  {receta.map((r) => {
                    const prop = r3(Number(r.cantidad) * cantidad);
                    const disponible = hay[r.insumo_id] ?? 0;
                    return (
                      <tr key={r.insumo_id}>
                        <td>{r.insumo}<div className="text-xs text-muted-foreground">{r.codigo}</div></td>
                        <td className="num">{cant(prop)} {r.unidad}</td>
                        <td className={`num ${disponible < prop ? 'font-medium text-destructive' : ''}`}>{cant(disponible)} {r.unidad}</td>
                        <td><input name={`ins_${r.insumo_id}`} type="number" step="any" min={0} defaultValue={prop} className="input w-32" /> <span className="text-xs text-muted-foreground">{r.unidad}</span></td>
                        <td className="num">{r.costo_unitario == null ? <span className="text-warning-foreground">Sin costo</span> : pesos(prop * Number(r.costo_unitario))}</td>
                      </tr>
                    );
                  })}
                  <tr>
                    <td colSpan={4} className="font-medium">Costo de insumos estimado (por unidad: {pesos((receta ?? []).reduce((s, r) => s + Number(r.subtotal ?? 0), 0))})</td>
                    <td className="num font-semibold">{pesos((receta ?? []).reduce((s, r) => s + Number(r.subtotal ?? 0), 0) * cantidad)}</td>
                  </tr>
                </tbody>
              </TablaApilada>
            ) : (
              <div className="rounded-lg bg-warning/15 px-4 py-3 text-sm text-warning-foreground">
                Este producto no tiene receta. Podés <Link href={`/insumos?tab=recetas&p=${sp.producto}`} className="link">cargarla</Link> o indicar abajo el insumo usado.
              </div>
            )}
            <div className="flex flex-wrap items-end gap-2">
              <Campo etiqueta="Otro insumo usado (opcional)" className="min-w-56">
                <select name="extra_insumo" className="input w-full">
                  <option value="">—</option>
                  {insumos?.map((i) => <option key={i.id} value={i.id}>{i.nombre} ({i.unidad})</option>)}
                </select>
              </Campo>
              <Campo etiqueta="Cantidad"><input name="extra_cantidad" type="number" step="any" min={0} className="input w-32" /></Campo>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <Campo etiqueta="Fecha"><input type="date" name="fecha" defaultValue={hoy()} className="input w-full" /></Campo>
              <Campo etiqueta="Nota" className="sm:col-span-2"><input name="nota" className="input w-full" placeholder="Lote, remito del fasonero, mermas…" /></Campo>
            </div>
            <Enviar confirmar="¿Registrar la producción? Descuenta los insumos y suma el producto terminado.">Registrar producción</Enviar>
          </form>
        )}
      </Panel>

      <Panel titulo={`Producciones (${totalProds ?? 0})`}>
        <TablaApilada>
          <thead><tr><th>#</th><th>Fecha</th><th>Dónde</th><th>Producto</th><th className="num">Unidades</th><th className="num">Costo insumos</th><th className="num">Por unidad</th><th>Nota</th><th></th></tr></thead>
          <tbody>
            {prods?.map((p) => (
              <tr key={p.id} className={p.anulada ? 'text-muted-foreground line-through' : ''}>
                <td>{p.numero}</td>
                <td>{fecha(p.fecha)}</td>
                <td>{p.deposito}</td>
                <td>{p.producto}</td>
                <td className="num">{cant(p.cantidad)}</td>
                <td className="num">{pesos(p.costo_insumos)}{p.insumos_sin_costo > 0 && <div className="text-xs text-warning-foreground no-underline">{p.insumos_sin_costo} insumo(s) sin costo</div>}</td>
                <td className="num">{pesos(p.costo_unitario)}</td>
                <td className="max-w-xs truncate text-xs text-muted-foreground">{p.notas}</td>
                <td>
                  {p.anulada ? <Insignia tono={tonoEstado('anulada')}>Anulada</Insignia> : embDe.get(p.id) ? (
                    <Link href={`/bodega/embotellados/${embDe.get(p.id)!.id}`} className="link whitespace-nowrap text-xs">Embotellado {embDe.get(p.id)!.codigo}</Link>
                  ) : (
                    <form action={anularProduccion}>
                      <input type="hidden" name="id" value={p.id} />
                      <Enviar variante="peligro" confirmar="¿Anular la producción? Se devuelven los insumos y se descuenta el producto terminado del depósito.">Anular</Enviar>
                    </form>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </TablaApilada>
        {!prods?.length && <Vacio>Todavía no registraste producciones.</Vacio>}
        <Paginador total={totalProds ?? 0} pagina={pagina} porPagina={POR_PAGINA} href={(n) => armarUrl('/produccion', { deposito: sp.deposito, producto: sp.producto, cantidad: sp.cantidad })({ pagina: n > 1 ? String(n) : undefined })} />
      </Panel>
    </>
  );
}
