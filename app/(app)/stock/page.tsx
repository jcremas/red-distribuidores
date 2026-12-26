import { sesion } from '@/lib/auth';
import { traerTodo } from '@/lib/traer-todo';
import { cartera } from '@/lib/cartera';
import { cajas, et, fecha, numero, pesos } from '@/lib/format';
import { Aviso } from '@/components/ui';
import { ExportarCSV } from '@/components/client';
import { BOTON, Encabezado, Panel, Vacio } from '@/components/svi/pagina';
import { Kpi } from '@/components/svi/kpi';
import { Insignia } from '@/components/svi/insignias';
import { EnviarSvi } from '@/components/svi/enviar';
import { Campo } from '@/components/svi/hoja';
import { Chip, ListaAdaptable, armarUrl } from '@/components/svi/lista';
import { ajustarStock, guardarStockMinimo } from '../acciones';

export default async function Stock({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; d?: string; modalidad?: string; v?: string }> }) {
  const sp = await searchParams;
  const { supabase, interno, user } = await sesion();
  const c = interno ? await cartera(supabase, sp.v, user.id) : null;
  // Distribuidores × productos puede pasar de 1000 filas: se lee todo en tandas (totales y exportación completos).
  const consulta = () => {
    let q = supabase.from('v_stock_detalle').select('*').order('distribuidor').order('producto').order('distribuidor_id').order('producto_id');
    if (sp.d) q = q.eq('distribuidor_id', sp.d);
    if (c?.ids) q = q.in('distribuidor_id', c.ids);
    return q;
  };
  const [data, { data: ds }, { data: productos }, { data: minimos }, { data: movs }] = await Promise.all([
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    traerTodo<any>(consulta),
    interno ? supabase.from('distribuidores').select('id,razon_social').eq('tipo', 'distribuidor').order('razon_social') : Promise.resolve({ data: [] }),
    supabase.from('productos').select('id,nombre,stock_minimo').eq('activo', true).order('nombre'),
    supabase.from('stock_minimos').select('distribuidor_id,producto_id,minimo'),
    (sp.d || !interno)
      ? (() => {
          let m = supabase.from('movimientos_stock').select('*, productos(nombre)').order('fecha', { ascending: false }).order('created_at', { ascending: false }).limit(40);
          if (sp.d) m = m.eq('distribuidor_id', sp.d);
          return m;
        })()
      : Promise.resolve({ data: null }),
  ]);
  let filas = (data ?? []).filter((r) => r.total !== 0 || r.firme !== 0 || r.consignacion !== 0);
  if (sp.modalidad === 'consignacion') filas = filas.filter((r) => r.consignacion > 0);
  // Mínimo de cada renglón: el del distribuidor o, si no tiene, el general del producto (0056)
  const propio = new Map((minimos ?? []).map((m) => [m.distribuidor_id + m.producto_id, m.minimo as number]));
  const general = new Map((productos ?? []).map((p) => [p.id as string, p.stock_minimo as number | null]));
  const minimoDe = (r: { distribuidor_id: string; producto_id: string }) => propio.get(r.distribuidor_id + r.producto_id) ?? general.get(r.producto_id) ?? null;
  const sum = (k: string) => filas.reduce((s, r) => s + Number(r[k] ?? 0), 0);

  // Totales por producto en toda la red
  const porProducto = Object.values(
    filas.reduce<Record<string, { producto: string; firme: number; consignacion: number; total: number; vendidas_30d: number; upc: number }>>((acc, r) => {
      const a = (acc[r.producto_id] ??= { producto: r.producto, firme: 0, consignacion: 0, total: 0, vendidas_30d: 0, upc: r.unidades_por_caja });
      a.firme += r.firme; a.consignacion += r.consignacion; a.total += r.total; a.vendidas_30d += r.vendidas_30d;
      return acc;
    }, {}),
  ).sort((a, b) => a.producto.localeCompare(b.producto));

  const caja = 'h-11 w-full rounded-lg border border-border bg-card px-3 text-sm text-foreground md:h-9';
  const filtro = armarUrl('/stock', { d: sp.d, modalidad: sp.modalidad, v: sp.v });
  const mia = c?.vendedores.some((x) => x.id === c.yo);
  const nombreD = sp.d ? ds?.find((d) => d.id === sp.d)?.razon_social : null;
  const cobertura = (total: number, v30: number) => (v30 ? `${Math.round(total / (v30 / 30))} d` : '—');
  const fila = 'flex items-center gap-3 px-4 py-3 text-sm';

  return (
    <div className="font-svi">
      <Encabezado sobre={interno ? 'Red de Distribuidores' : 'Mi negocio'}
        titulo={interno ? 'Stock en la red' : 'Mi stock'}
        bajada="Calculado automáticamente: entregas − ventas a clientes − devoluciones ± ajustes por conteo"
        acciones={<ExportarCSV nombre="stock" filas={filas.map((r) => ({ Distribuidor: r.distribuidor, SKU: r.sku, Producto: r.producto, Firme: r.firme, Consignacion: r.consignacion, Total: r.total, 'Vendidas 30d': r.vendidas_30d, 'Cobertura dias': r.dias_cobertura ?? '', 'Valor consignacion': r.valor_consignacion }))} />} />
      <Aviso sp={sp} />
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi etiqueta="Unidades totales" valor={numero(sum('total'))} />
        <Kpi etiqueta="En firme" valor={numero(sum('firme'))} detalle="Ya facturado al distribuidor" orden={1} />
        <Kpi etiqueta="En consignación" valor={numero(sum('consignacion'))} detalle={`${pesos(sum('valor_consignacion'))} de mercadería tuya`} orden={2} />
        <Kpi etiqueta="Vendidas en 30 días" valor={numero(sum('vendidas_30d'))} orden={3} />
      </div>
      {interno && (
        <div className="mb-5 space-y-3">
          <form action="/stock" className="flex flex-wrap items-end gap-2">
            {sp.v && <input type="hidden" name="v" value={sp.v} />}
            {sp.modalidad && <input type="hidden" name="modalidad" value={sp.modalidad} />}
            <select name="d" defaultValue={sp.d ?? ''} aria-label="Distribuidor" className={`${caja} min-w-0 flex-1 basis-56 md:w-auto md:flex-none`}>
              <option value="">Toda la red</option>
              {ds?.filter((d) => !c?.ids || c.ids.includes(d.id)).map((d) => <option key={d.id} value={d.id}>{d.razon_social}</option>)}
            </select>
            <button className={BOTON.borde}>Ver</button>
          </form>
          <div className="flex flex-wrap items-center gap-1.5">
            <Chip href={filtro({ modalidad: sp.modalidad === 'consignacion' ? undefined : 'consignacion' })} activo={sp.modalidad === 'consignacion'}>Solo con consignación</Chip>
            {c && c.vendedores.length > 0 && (mia
              ? <Chip href={filtro({ v: c.v === c.yo ? undefined : c.yo })} activo={c.v === c.yo}>Mi cartera</Chip>
              : c.v ? <Chip href={filtro({ v: undefined })} activo>Cartera de {c.vendedores.find((x) => x.id === c.v)?.nombre}</Chip> : null)}
            {sp.d && <Chip href={filtro({ d: undefined })} activo>{nombreD ?? 'Distribuidor'}</Chip>}
          </div>
        </div>
      )}

      {interno && !sp.d && porProducto.length > 0 && (
        <section className="mb-6">
          <h2 className="mb-2 text-[15px] font-semibold">Total de la red por producto</h2>
          <ListaAdaptable
            tabla={
              <table className="tabla w-full text-sm">
                <thead><tr><th>Producto</th><th className="num">Firme</th><th className="num">Consignación</th><th className="num">Total</th><th className="num">Cajas</th><th className="num">Venta 30d</th><th className="num">Cobertura</th></tr></thead>
                <tbody>
                  {porProducto.map((r) => (
                    <tr key={r.producto}>
                      <td>{r.producto}</td><td className="num">{numero(r.firme)}</td><td className="num">{numero(r.consignacion)}</td>
                      <td className="num font-medium">{numero(r.total)}</td><td className="num">{cajas(r.total, r.upc)}</td><td className="num">{numero(r.vendidas_30d)}</td>
                      <td className="num">{cobertura(r.total, r.vendidas_30d)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            }
            tarjetas={porProducto.map((r) => (
              <li key={r.producto} className={fila}>
                <span className="min-w-0 flex-1"><span className="block truncate font-medium">{r.producto}</span>
                  <span className="block text-xs text-muted-foreground">Firme {numero(r.firme)} · consig. {numero(r.consignacion)} · venta 30d {numero(r.vendidas_30d)} · cobertura {cobertura(r.total, r.vendidas_30d)}</span></span>
                <span className="text-right"><span className="block font-medium tabular-nums">{numero(r.total)}</span><span className="block text-xs text-muted-foreground">{cajas(r.total, r.upc)}</span></span>
              </li>
            ))} />
        </section>
      )}

      <section>
        {interno && <h2 className="mb-2 text-[15px] font-semibold">Detalle por distribuidor</h2>}
        <ListaAdaptable
          vacio={filas.length ? undefined : <Vacio titulo="Sin stock" texto={sp.d || sp.modalidad ? 'Probá sacando un filtro.' : 'El stock aparece cuando se entrega el primer pedido.'} />}
          tabla={
            <table className="tabla w-full text-sm">
              <thead>
                <tr>{interno && <th>Distribuidor</th>}<th>Producto</th><th className="num">Firme</th><th className="num">Consig.</th><th className="num">Total</th><th className="num">Cajas</th><th className="num">Mínimo</th><th className="num">Venta 30d</th><th className="num">Cobertura</th><th className="num">Valor consig.</th><th>Últ. mov.</th></tr>
              </thead>
              <tbody>
                {filas.map((r) => {
                  const minimo = minimoDe(r);
                  const bajo = r.dias_cobertura !== null && r.dias_cobertura < r.cobertura_objetivo_dias / 2;
                  return (
                    <tr key={r.distribuidor_id + r.producto_id}>
                      {interno && <td>{r.distribuidor}</td>}
                      <td>{r.producto}</td>
                      <td className="num">{numero(r.firme)}</td>
                      <td className="num">{numero(r.consignacion)}</td>
                      <td className="num font-medium">{numero(r.total)}</td>
                      <td className="num">{cajas(r.total, r.unidades_por_caja)}</td>
                      <td className="num whitespace-nowrap">{minimo ?? '—'}{minimo != null && r.total < minimo && <Insignia tono="alerta" className="ml-1.5">Quedan pocas</Insignia>}</td>
                      <td className="num">{numero(r.vendidas_30d)}</td>
                      <td className="num">{r.dias_cobertura === null ? '—' : <span className={bajo ? 'font-medium text-destructive' : ''}>{r.dias_cobertura} d</span>}</td>
                      <td className="num">{pesos(r.valor_consignacion)}</td>
                      <td className="tabular-nums">{fecha(r.ultimo_movimiento)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          }
          tarjetas={filas.map((r) => {
            const minimo = minimoDe(r);
            const bajo = r.dias_cobertura !== null && r.dias_cobertura < r.cobertura_objetivo_dias / 2;
            return (
              <li key={r.distribuidor_id + r.producto_id} className={fila}>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{r.producto}</span>
                  <span className="block text-xs text-muted-foreground">{interno ? `${r.distribuidor} · ` : ''}Firme {numero(r.firme)} · consig. {numero(r.consignacion)}{r.consignacion > 0 ? ` (${pesos(r.valor_consignacion)})` : ''}</span>
                  <span className="mt-1 flex flex-wrap gap-1.5">
                    {minimo != null && r.total < minimo && <Insignia tono="alerta">Quedan pocas</Insignia>}
                    {r.dias_cobertura !== null && <Insignia tono={bajo ? 'peligro' : 'neutro'}>Cobertura {r.dias_cobertura} d</Insignia>}
                  </span>
                </span>
                <span className="text-right"><span className="block font-medium tabular-nums">{numero(r.total)}</span><span className="block text-xs text-muted-foreground">{cajas(r.total, r.unidades_por_caja)}</span></span>
              </li>
            );
          })} />
      </section>

      {movs && (
        <section className="mt-6">
          <h2 className="mb-2 text-[15px] font-semibold">Últimos movimientos</h2>
          <ListaAdaptable
            vacio={movs.length ? undefined : <Vacio titulo="Sin movimientos" />}
            tabla={
              <table className="tabla w-full text-sm">
                <thead><tr><th>Fecha</th><th>Producto</th><th>Movimiento</th><th>Modalidad</th><th className="num">Cantidad</th><th>Nota</th></tr></thead>
                <tbody>
                  {movs.map((m) => (
                    <tr key={m.id}>
                      <td className="tabular-nums">{fecha(m.fecha)}</td><td>{m.productos?.nombre}</td><td>{et(m.tipo)}</td>
                      <td><Insignia tono={m.modalidad === 'consignacion' ? 'info' : 'neutro'}>{et(m.modalidad)}</Insignia></td>
                      <td className={`num font-medium ${m.cantidad < 0 ? 'text-destructive' : 'text-success'}`}>{m.cantidad > 0 ? '+' : ''}{m.cantidad}</td>
                      <td className="text-xs text-muted-foreground">{m.nota}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            }
            tarjetas={movs.map((m) => (
              <li key={m.id} className={fila}>
                <span className="min-w-0 flex-1"><span className="block truncate font-medium">{m.productos?.nombre}</span>
                  <span className="block truncate text-xs text-muted-foreground">{fecha(m.fecha)} · {et(m.tipo)} · {et(m.modalidad)}{m.nota ? ` · ${m.nota}` : ''}</span></span>
                <span className={`font-medium tabular-nums ${m.cantidad < 0 ? 'text-destructive' : 'text-success'}`}>{m.cantidad > 0 ? '+' : ''}{m.cantidad}</span>
              </li>
            ))} />
        </section>
      )}

      <Panel titulo="Stock mínimo por producto" className="mt-6"
        bajada={`Por debajo del mínimo, ${interno ? 'sus' : 'tus'} clientes ven «Últimas cajas» en la tienda; si no llega a una caja, «Sin stock». Lo confirmado y no entregado se descuenta. Dejalo vacío para volver al mínimo general del producto.`}>
        <form action={guardarStockMinimo} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 lg:items-end">
          {interno && <Campo etiqueta="Distribuidor"><select name="distribuidor_id" required defaultValue={sp.d ?? ''} className={caja}><option value="">Elegí…</option>{ds?.map((d) => <option key={d.id} value={d.id}>{d.razon_social}</option>)}</select></Campo>}
          <Campo etiqueta="Producto"><select name="producto_id" required className={caja}><option value="">Elegí…</option>{productos?.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}</select></Campo>
          <Campo etiqueta="Mínimo (botellas)"><input name="minimo" type="number" min={1} step={1} inputMode="numeric" className={caja} /></Campo>
          <div><EnviarSvi variante="borde">Guardar mínimo</EnviarSvi></div>
        </form>
      </Panel>

      {interno && (
        <Panel titulo="Ajuste manual de stock" className="mt-6"
          bajada="Para la carga inicial del stock que ya tiene cada distribuidor, usá un ajuste positivo por producto (o un conteo físico).">
          <form action={ajustarStock} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 lg:items-end">
            <Campo etiqueta="Distribuidor"><select name="distribuidor_id" required defaultValue={sp.d ?? ''} className={caja}><option value="">Elegí…</option>{ds?.map((d) => <option key={d.id} value={d.id}>{d.razon_social}</option>)}</select></Campo>
            <Campo etiqueta="Producto"><select name="producto_id" required className={caja}><option value="">Elegí…</option>{productos?.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}</select></Campo>
            <Campo etiqueta="Modalidad"><select name="modalidad" className={caja}><option value="firme">Firme</option><option value="consignacion">Consignación</option></select></Campo>
            <Campo etiqueta="Cantidad (+/−)"><input name="cantidad" type="number" required className={caja} /></Campo>
            <Campo etiqueta="Motivo"><input name="nota" required className={caja} placeholder="Rotura, carga inicial, corrección…" /></Campo>
            <div><EnviarSvi variante="borde">Ajustar</EnviarSvi></div>
          </form>
        </Panel>
      )}
    </div>
  );
}
