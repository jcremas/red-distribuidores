import { sesion } from '@/lib/auth';
import { cartera } from '@/lib/cartera';
import { FiltroCartera } from '@/components/cartera';
import { cajas, et, fecha, numero, pesos } from '@/lib/format';
import { Aviso, Badge, Campo, Card, Filtros, PageHeader, Stat, Tabla, Vacio } from '@/components/ui';
import { Enviar, ExportarCSV } from '@/components/client';
import { ajustarStock } from '../acciones';

export default async function Stock({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; d?: string; modalidad?: string; v?: string }> }) {
  const sp = await searchParams;
  const { supabase, interno, user } = await sesion();
  const c = interno ? await cartera(supabase, sp.v, user.id) : null;
  let q = supabase.from('v_stock_detalle').select('*').order('distribuidor').order('producto');
  if (sp.d) q = q.eq('distribuidor_id', sp.d);
  if (c?.ids) q = q.in('distribuidor_id', c.ids);
  const [{ data }, { data: ds }, { data: productos }, { data: movs }] = await Promise.all([
    q,
    interno ? supabase.from('distribuidores').select('id,razon_social').eq('tipo', 'distribuidor').order('razon_social') : Promise.resolve({ data: [] }),
    interno ? supabase.from('productos').select('id,nombre').eq('activo', true).order('nombre') : Promise.resolve({ data: [] }),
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
  const sum = (k: string) => filas.reduce((s, r) => s + Number(r[k] ?? 0), 0);

  // Totales por producto en toda la red
  const porProducto = Object.values(
    filas.reduce<Record<string, { producto: string; firme: number; consignacion: number; total: number; vendidas_30d: number; upc: number }>>((acc, r) => {
      const a = (acc[r.producto_id] ??= { producto: r.producto, firme: 0, consignacion: 0, total: 0, vendidas_30d: 0, upc: r.unidades_por_caja });
      a.firme += r.firme; a.consignacion += r.consignacion; a.total += r.total; a.vendidas_30d += r.vendidas_30d;
      return acc;
    }, {}),
  ).sort((a, b) => a.producto.localeCompare(b.producto));

  return (
    <>
      <PageHeader
        titulo={interno ? 'Stock en la red' : 'Mi stock'}
        sub="Calculado automáticamente: entregas − ventas a clientes − devoluciones ± ajustes por conteo"
        acciones={<ExportarCSV nombre="stock" filas={filas.map((r) => ({ Distribuidor: r.distribuidor, SKU: r.sku, Producto: r.producto, Firme: r.firme, Consignacion: r.consignacion, Total: r.total, 'Vendidas 30d': r.vendidas_30d, 'Cobertura dias': r.dias_cobertura ?? '', 'Valor consignacion': r.valor_consignacion }))} />}
      />
      <Aviso sp={sp} />
      <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Unidades totales" valor={numero(sum('total'))} />
        <Stat label="En firme" valor={numero(sum('firme'))} detalle="Ya facturado al distribuidor" />
        <Stat label="En consignación" valor={numero(sum('consignacion'))} detalle={`${pesos(sum('valor_consignacion'))} de mercadería tuya`} />
        <Stat label="Vendidas últimos 30 días" valor={numero(sum('vendidas_30d'))} />
      </div>
      {interno && (
        <Filtros>
          {c && <FiltroCartera c={c} />}
          <select name="d" defaultValue={sp.d ?? ''} className="input">
            <option value="">Toda la red</option>
            {ds?.filter((d) => !c?.ids || c.ids.includes(d.id)).map((d) => <option key={d.id} value={d.id}>{d.razon_social}</option>)}
          </select>
          <select name="modalidad" defaultValue={sp.modalidad ?? ''} className="input">
            <option value="">Firme + consignación</option>
            <option value="consignacion">Solo con consignación</option>
          </select>
          <button className="btn-sec">Filtrar</button>
        </Filtros>
      )}

      {interno && !sp.d && porProducto.length > 0 && (
        <Card titulo="Total de la red por producto" className="mb-6">
          <Tabla>
            <thead><tr><th>Producto</th><th className="num">Firme</th><th className="num">Consignación</th><th className="num">Total</th><th className="num">Cajas</th><th className="num">Venta 30d</th><th className="num">Cobertura</th></tr></thead>
            <tbody>
              {porProducto.map((r) => (
                <tr key={r.producto}>
                  <td>{r.producto}</td><td className="num">{r.firme}</td><td className="num">{r.consignacion}</td>
                  <td className="num font-medium">{r.total}</td><td className="num">{cajas(r.total, r.upc)}</td><td className="num">{r.vendidas_30d}</td>
                  <td className="num">{r.vendidas_30d ? `${Math.round(r.total / (r.vendidas_30d / 30))} d` : '—'}</td>
                </tr>
              ))}
            </tbody>
          </Tabla>
        </Card>
      )}

      <Card titulo={interno ? 'Detalle por distribuidor' : undefined}>
        <Tabla>
          <thead>
            <tr>{interno && <th>Distribuidor</th>}<th>Producto</th><th className="num">Firme</th><th className="num">Consig.</th><th className="num">Total</th><th className="num">Cajas</th><th className="num">Venta 30d</th><th className="num">Cobertura</th><th className="num">Valor consig.</th><th>Últ. mov.</th></tr>
          </thead>
          <tbody>
            {filas.map((r) => {
              const bajo = r.dias_cobertura !== null && r.dias_cobertura < r.cobertura_objetivo_dias / 2;
              return (
                <tr key={r.distribuidor_id + r.producto_id}>
                  {interno && <td>{r.distribuidor}</td>}
                  <td>{r.producto}</td>
                  <td className="num">{r.firme}</td>
                  <td className="num">{r.consignacion}</td>
                  <td className="num font-medium">{r.total}</td>
                  <td className="num">{cajas(r.total, r.unidades_por_caja)}</td>
                  <td className="num">{r.vendidas_30d}</td>
                  <td className="num">{r.dias_cobertura === null ? '—' : <span className={bajo ? 'font-medium text-destructive' : ''}>{r.dias_cobertura} d</span>}</td>
                  <td className="num">{pesos(r.valor_consignacion)}</td>
                  <td>{fecha(r.ultimo_movimiento)}</td>
                </tr>
              );
            })}
          </tbody>
        </Tabla>
        {!filas.length && <Vacio>Sin stock.</Vacio>}
      </Card>

      {movs && (
        <Card titulo="Últimos movimientos" className="mt-6">
          <Tabla>
            <thead><tr><th>Fecha</th><th>Producto</th><th>Movimiento</th><th>Modalidad</th><th className="num">Cantidad</th><th>Nota</th></tr></thead>
            <tbody>
              {movs.map((m) => (
                <tr key={m.id}>
                  <td>{fecha(m.fecha)}</td><td>{m.productos?.nombre}</td><td>{et(m.tipo)}</td>
                  <td><Badge estado={m.modalidad}>{et(m.modalidad)}</Badge></td>
                  <td className={`num font-medium ${m.cantidad < 0 ? 'text-destructive' : 'text-success'}`}>{m.cantidad > 0 ? '+' : ''}{m.cantidad}</td>
                  <td className="text-xs text-muted-foreground">{m.nota}</td>
                </tr>
              ))}
            </tbody>
          </Tabla>
        </Card>
      )}

      {interno && (
        <Card titulo="Ajuste manual de stock" className="mt-6">
          <form action={ajustarStock} className="flex flex-wrap items-end gap-3">
            <Campo label="Distribuidor"><select name="distribuidor_id" required defaultValue={sp.d ?? ''} className="input"><option value="">Elegí…</option>{ds?.map((d) => <option key={d.id} value={d.id}>{d.razon_social}</option>)}</select></Campo>
            <Campo label="Producto"><select name="producto_id" required className="input"><option value="">Elegí…</option>{productos?.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}</select></Campo>
            <Campo label="Modalidad"><select name="modalidad" className="input"><option value="firme">Firme</option><option value="consignacion">Consignación</option></select></Campo>
            <Campo label="Cantidad (+/−)"><input name="cantidad" type="number" required className="input w-28" /></Campo>
            <Campo label="Motivo" className="min-w-52 flex-1"><input name="nota" required className="input w-full" placeholder="Rotura, carga inicial, corrección…" /></Campo>
            <Enviar variante="secundario">Ajustar</Enviar>
          </form>
          <p className="mt-2 text-xs text-muted-foreground">Para la carga inicial del stock que ya tiene cada distribuidor, usá un ajuste positivo por producto (o un conteo físico).</p>
        </Card>
      )}
    </>
  );
}
