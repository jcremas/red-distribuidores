import { sesionCliente } from '@/lib/auth';
import { traerTodo } from '@/lib/traer-todo';
import { fecha, hoy, numero, pesos, diasDesdeHoy } from '@/lib/format';
import type { CompraCliente } from '@/lib/portal';
import { Vacio } from '@/components/ui';
import { ExportarCSV } from '@/components/client';
import { Encabezado, Panel } from '@/components/svi/pagina';
import { Kpi } from '@/components/svi/kpi';
import { TablaApilada } from '@/components/svi/tabla-apilada';
import { FormFiltros } from '@/components/svi/lista';

export default async function MisCompras({ searchParams }: { searchParams: Promise<{ desde?: string; hasta?: string }> }) {
  const sp = await searchParams;
  const { supabase, cliente } = await sesionCliente();
  const hasta = sp.hasta || hoy();
  const desde = sp.desde || diasDesdeHoy(-365);
  // En tandas: un año de compras puede pasar de 1000 renglones (totales y CSV completos).
  const C = await traerTodo<CompraCliente>(() => supabase.rpc('compras_cliente', { p_desde: desde, p_hasta: hasta }).order('fecha').order('venta_id').order('producto_id').order('cantidad'));
  const importe = (c: CompraCliente) => c.cantidad * Number(c.precio_venta ?? 0);
  const unidades = C.reduce((s, c) => s + c.cantidad, 0);
  const total = C.reduce((s, c) => s + importe(c), 0);
  // por producto
  const porProducto = new Map<string, { producto: string; unidades: number; importe: number }>();
  for (const c of C) {
    const p = porProducto.get(c.producto_id) ?? { producto: c.producto, unidades: 0, importe: 0 };
    p.unidades += c.cantidad;
    p.importe += importe(c);
    porProducto.set(c.producto_id, p);
  }
  const productos = [...porProducto.values()].sort((a, b) => b.unidades - a.unidades);

  return (
    <>
      <Encabezado sobre="Portal de clientes"
        titulo="Mis compras"
        bajada={`Lo que te vendió ${cliente.distribuidor}, según lo que registra en la red`}
        acciones={<ExportarCSV nombre="mis-compras" filas={C.map((c) => ({ Fecha: c.fecha, Comprobante: c.comprobante ?? '', Producto: c.producto, SKU: c.sku, Cantidad: c.cantidad, Precio: c.precio_venta ?? '', Importe: importe(c) }))} />}
      />
      <FormFiltros>
        <label className="text-xs text-muted-foreground">Desde<input type="date" name="desde" defaultValue={desde} className="input block" /></label>
        <label className="text-xs text-muted-foreground">Hasta<input type="date" name="hasta" defaultValue={hasta} className="input block" /></label>
        <button className="btn-sec">Ver</button>
      </FormFiltros>
      <div className="grid gap-3 sm:grid-cols-3">
        <Kpi etiqueta="Unidades" valor={numero(unidades)} />
        <Kpi etiqueta="Importe" valor={pesos(total)} />
        <Kpi etiqueta="Productos distintos" valor={numero(productos.length)} />
      </div>
      <div className="mt-6 grid gap-6 xl:grid-cols-3">
        <Panel titulo="Detalle" className="xl:col-span-2">
          <TablaApilada>
            <thead><tr><th>Fecha</th><th>Comprobante</th><th>Producto</th><th className="num">Cantidad</th><th className="num">Precio</th><th className="num">Importe</th></tr></thead>
            <tbody>
              {C.map((c, i) => (
                <tr key={i}>
                  <td>{fecha(c.fecha)}</td>
                  <td>{c.comprobante ?? '—'}</td>
                  <td>{c.producto}</td>
                  <td className="num">{numero(c.cantidad)}</td>
                  <td className="num">{c.precio_venta == null ? '—' : pesos(c.precio_venta)}</td>
                  <td className="num">{c.precio_venta == null ? '—' : pesos(importe(c))}</td>
                </tr>
              ))}
            </tbody>
          </TablaApilada>
          {!C.length && <Vacio>No hay compras en estas fechas.</Vacio>}
        </Panel>
        <Panel titulo="Por producto">
          <TablaApilada>
            <thead><tr><th>Producto</th><th className="num">Unid.</th><th className="num">Importe</th></tr></thead>
            <tbody>
              {productos.map((p) => (
                <tr key={p.producto}><td>{p.producto}</td><td className="num">{numero(p.unidades)}</td><td className="num">{pesos(p.importe)}</td></tr>
              ))}
            </tbody>
          </TablaApilada>
          {!productos.length && <Vacio>—</Vacio>}
        </Panel>
      </div>
    </>
  );
}
