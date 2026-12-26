import Link from 'next/link';
import { traerTodo } from '@/lib/traer-todo';
import { sesionInterna } from '@/lib/auth';
import { fecha, hoy, pesos } from '@/lib/format';
import { Aviso } from '@/components/ui';
import { Enviar, ExportarCSV } from '@/components/client';
import { Encabezado, Panel, Vacio } from '@/components/svi/pagina';
import { Kpi } from '@/components/svi/kpi';
import { Insignia } from '@/components/svi/insignias';
import { tonoEstado } from '@/components/svi/tonos';
import { EnviarSvi } from '@/components/svi/enviar';
import { Campo } from '@/components/svi/hoja';
import { ListaAdaptable } from '@/components/svi/lista';

const caja = 'h-11 w-full rounded-lg border border-border bg-card px-3 text-sm text-foreground md:h-9';
import { facturarConsignacion, facturarPedido } from '../../acciones';

type Item = {
  venta_item_id: string; venta_id: string; distribuidor_id: string; distribuidor: string; fecha: string;
  comprobante: string | null; cliente: string | null; producto: string; cantidad: number; precio_consignacion: number; importe: number;
};

export default async function AFacturar({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const sp = await searchParams;
  const { supabase } = await sesionInterna();
  // Se lee todo en tandas: con más de 1000 renglones la lista, los totales y el CSV quedarían cortados.
  const [pedidos, consig] = await Promise.all([
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    traerTodo<any>(() => supabase.from('v_pedidos_a_facturar').select('*').order('fecha').order('id')),
    traerTodo<Item>(() => supabase.from('v_consignacion_a_facturar').select('*').order('fecha').order('venta_item_id')),
  ]);
  const items = (consig ?? []) as Item[];
  const porDist = new Map<string, { nombre: string; items: Item[]; total: number; unidades: number }>();
  for (const i of items) {
    const g = porDist.get(i.distribuidor_id) ?? { nombre: i.distribuidor, items: [], total: 0, unidades: 0 };
    g.items.push(i);
    g.total += Number(i.importe);
    g.unidades += Number(i.cantidad);
    porDist.set(i.distribuidor_id, g);
  }
  const entregados = (pedidos ?? []).filter((p) => p.estado === 'entregado');
  const totPed = entregados.reduce((s, p) => s + Number(p.importe), 0);
  const totCons = items.reduce((s, i) => s + Number(i.importe), 0);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const formFacturar = (p: any) => (
    <form action={facturarPedido} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="id" value={p.id} />
      <input type="hidden" name="volver" value="/cuenta-corriente/a-facturar" />
      <input name="numero" required className={`${caja} w-40`} placeholder="N° de factura" aria-label={`Número de factura del pedido #${p.numero}`} />
      <input type="date" name="fecha" defaultValue={hoy()} className={`${caja} w-auto`} aria-label="Fecha de la factura" />
      <EnviarSvi variante="borde">Facturar</EnviarSvi>
    </form>
  );
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const estadoPedido = (p: any) => <Insignia tono={tonoEstado(p.estado)}>{p.estado === 'entregado' ? `Entregado ${fecha(p.fecha_entrega)}` : 'Confirmado, sin entregar'}</Insignia>;

  return (
    <div className="font-svi">
      <Link href="/cuenta-corriente" className="mb-3 inline-flex min-h-[44px] items-center text-sm font-medium text-primary hover:underline md:min-h-0 print:hidden">← Cuenta corriente</Link>
      <Encabezado sobre="Red · Cobranzas"
        titulo="A facturar"
        bajada="La deuda del distribuidor nace con la factura: lo que está acá todavía no es deuda"
        acciones={
          <ExportarCSV
            nombre="a-facturar"
            filas={[
              ...(pedidos ?? []).map((p) => ({ Tipo: 'Pedido en firme', Distribuidor: p.distribuidor, Fecha: p.fecha_entrega ?? p.fecha, Detalle: `Pedido #${p.numero} (${p.estado})`, Unidades: p.unidades, Importe: p.importe })),
              ...items.map((i) => ({ Tipo: 'Consignación vendida', Distribuidor: i.distribuidor, Fecha: i.fecha, Detalle: `${i.producto}${i.cliente ? ` · ${i.cliente}` : ''}`, Unidades: i.cantidad, Importe: i.importe })),
            ]}
          />
        }
      />
      <Aviso sp={sp} />
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-3">
        <Kpi etiqueta="Pedidos entregados sin facturar" valor={pesos(totPed)} detalle={`${entregados.length} pedidos`} tono={entregados.length ? 'alerta' : 'ok'} />
        <Kpi etiqueta="Consignación vendida sin facturar" valor={pesos(totCons)} detalle={`${porDist.size} distribuidores`} tono={items.length ? 'alerta' : 'ok'} orden={1} />
        <Kpi etiqueta="Total a facturar" valor={pesos(totPed + totCons)} orden={2} />
      </div>

      <section className="mb-6">
        <h2 className="mb-2 text-[15px] font-semibold">Pedidos en firme sin facturar <span className="font-normal text-muted-foreground">· {pedidos?.length ?? 0}</span></h2>
        <ListaAdaptable
          vacio={pedidos?.length ? undefined : <Vacio titulo="Nada para facturar" texto="No hay pedidos en firme sin facturar." />}
          tabla={
            <table className="tabla w-full text-sm">
              <thead><tr><th>Pedido</th><th>Distribuidor</th><th>Estado</th><th className="num">Unidades</th><th className="num">Importe</th><th>Facturar</th></tr></thead>
              <tbody>
                {pedidos?.map((p) => (
                  <tr key={p.id}>
                    <td><Link href={`/pedidos/${p.id}`} className="link">#{p.numero}</Link><div className="text-xs text-muted-foreground">{fecha(p.fecha)}</div></td>
                    <td>{p.distribuidor}</td>
                    <td>{estadoPedido(p)}</td>
                    <td className="num">{p.unidades}</td>
                    <td className="num font-medium">{pesos(p.importe)}</td>
                    <td>{formFacturar(p)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          }
          tarjetas={(pedidos ?? []).map((p) => (
            <li key={p.id} className="space-y-2 px-4 py-3 text-sm">
              <div className="flex items-start gap-3">
                <span className="min-w-0 flex-1">
                  <Link href={`/pedidos/${p.id}`} className="block font-medium text-primary hover:underline">#{p.numero} · {p.distribuidor}</Link>
                  <span className="block text-xs text-muted-foreground">{fecha(p.fecha)} · {p.unidades} u.</span>
                  <span className="mt-1 block">{estadoPedido(p)}</span>
                </span>
                <span className="font-medium tabular-nums">{pesos(p.importe)}</span>
              </div>
              {formFacturar(p)}
            </li>
          ))} />
        <p className="mt-2 text-xs text-muted-foreground">El vencimiento es la fecha de la factura más el plazo de pago del distribuidor. Para elegir otro, facturá desde el pedido.</p>
      </section>

      <Panel titulo="Consignación vendida sin facturar"
        bajada="Se factura a precio de la lista del distribuidor vigente el día de cada venta. Las ventas de consignación anteriores a esta versión ya se habían cargado como deuda al venderse y no aparecen acá.">
        {porDist.size ? (
          <div className="grid gap-6">
            {[...porDist.entries()].map(([id, g]) => (
              <div key={id} className="rounded-xl border border-border p-4">
                <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="font-semibold">{g.nombre}</h3>
                  <span className="text-sm">{g.unidades} u · <strong className="tabular-nums">{pesos(g.total)}</strong></span>
                </div>
                <ul className="divide-y divide-border border-y border-border text-sm">
                  {g.items.map((i) => (
                    <li key={i.venta_item_id} className="flex items-start gap-3 py-2">
                      <span className="min-w-0 flex-1">
                        <span className="block">{i.cantidad} × {i.producto}</span>
                        <span className="block text-xs text-muted-foreground"><span className="tabular-nums">{fecha(i.fecha)}</span>{i.comprobante ? ` · ${i.comprobante}` : ''} · {i.cliente ?? 'sin cliente'} · {pesos(i.precio_consignacion)} c/u</span>
                      </span>
                      <span className="tabular-nums">{pesos(i.importe)}</span>
                    </li>
                  ))}
                </ul>
                <form action={facturarConsignacion} className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-5 lg:items-end print:hidden">
                  <input type="hidden" name="distribuidor_id" value={id} />
                  <input type="hidden" name="volver" value="/cuenta-corriente/a-facturar" />
                  <Campo etiqueta="Vendido hasta" ayuda="Factura todo lo vendido hasta esta fecha"><input type="date" name="hasta" defaultValue={hoy()} className={caja} /></Campo>
                  <Campo etiqueta="N° de factura *"><input name="numero" required className={caja} placeholder="A-0001-00001234" /></Campo>
                  <Campo etiqueta="Fecha"><input type="date" name="fecha" defaultValue={hoy()} className={caja} /></Campo>
                  <Campo etiqueta="Vencimiento" ayuda="Vacío: fecha + plazo de pago"><input type="date" name="vencimiento" className={caja} /></Campo>
                  <div><Enviar confirmar={`¿Facturar a ${g.nombre} la consignación vendida hasta la fecha indicada?`}>Facturar</Enviar></div>
                </form>
              </div>
            ))}
          </div>
        ) : (
          <Vacio titulo="Nada para facturar" texto="No hay consignación vendida sin facturar." />
        )}
      </Panel>
    </div>
  );
}
