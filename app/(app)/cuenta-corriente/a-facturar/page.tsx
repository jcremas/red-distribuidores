import Link from 'next/link';
import { traerTodo } from '@/lib/traer-todo';
import { sesionInterna } from '@/lib/auth';
import { fecha, hoy, pesos } from '@/lib/format';
import { Aviso, Badge, Campo, Card, Stat, Tabla, Vacio, PageHeader } from '@/components/ui';
import { Enviar, ExportarCSV } from '@/components/client';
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

  return (
    <>
      <PageHeader sobre="Red · Cobranzas"
        titulo="A facturar"
        sub={<><Link href="/cuenta-corriente" className="link">← Cuenta corriente</Link> · La deuda del distribuidor nace con la factura: lo que está acá todavía no es deuda</>}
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
      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        <Stat label="Pedidos entregados sin facturar" valor={pesos(totPed)} detalle={`${entregados.length} pedidos`} tono={entregados.length ? 'alerta' : 'ok'} />
        <Stat label="Consignación vendida sin facturar" valor={pesos(totCons)} detalle={`${porDist.size} distribuidores`} tono={items.length ? 'alerta' : 'ok'} />
        <Stat label="Total a facturar" valor={pesos(totPed + totCons)} />
      </div>

      <Card titulo={`Pedidos en firme sin facturar (${pedidos?.length ?? 0})`} className="mb-6">
        {pedidos?.length ? (
          <Tabla>
            <thead><tr><th>Pedido</th><th>Distribuidor</th><th>Estado</th><th className="num">Unidades</th><th className="num">Importe</th><th>Facturar</th></tr></thead>
            <tbody>
              {pedidos.map((p) => (
                <tr key={p.id}>
                  <td><Link href={`/pedidos/${p.id}`} className="link">#{p.numero}</Link><div className="text-xs text-muted-foreground">{fecha(p.fecha)}</div></td>
                  <td>{p.distribuidor}</td>
                  <td><Badge estado={p.estado}>{p.estado === 'entregado' ? `Entregado ${fecha(p.fecha_entrega)}` : 'Confirmado, sin entregar'}</Badge></td>
                  <td className="num">{p.unidades}</td>
                  <td className="num font-medium">{pesos(p.importe)}</td>
                  <td>
                    <form action={facturarPedido} className="flex flex-wrap items-center gap-2">
                      <input type="hidden" name="id" value={p.id} />
                      <input type="hidden" name="volver" value="/cuenta-corriente/a-facturar" />
                      <input name="numero" required className="input w-40" placeholder="N° de factura" aria-label={`Número de factura del pedido #${p.numero}`} />
                      <input type="date" name="fecha" defaultValue={hoy()} className="input" aria-label="Fecha de la factura" />
                      <Enviar variante="secundario">Facturar</Enviar>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </Tabla>
        ) : (
          <Vacio>No hay pedidos en firme sin facturar.</Vacio>
        )}
        <p className="mt-2 text-xs text-muted-foreground">El vencimiento es la fecha de la factura más el plazo de pago del distribuidor. Para elegir otro, facturá desde el pedido.</p>
      </Card>

      <Card titulo="Consignación vendida sin facturar">
        {porDist.size ? (
          <div className="grid gap-6">
            {[...porDist.entries()].map(([id, g]) => (
              <div key={id} className="rounded-lg border border-border p-4">
                <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="font-semibold">{g.nombre}</h3>
                  <span className="text-sm">{g.unidades} u · <strong>{pesos(g.total)}</strong></span>
                </div>
                <Tabla>
                  <thead><tr><th>Vendido</th><th>Cliente</th><th>Producto</th><th className="num">Cant.</th><th className="num">Precio</th><th className="num">Importe</th></tr></thead>
                  <tbody>
                    {g.items.map((i) => (
                      <tr key={i.venta_item_id}>
                        <td>{fecha(i.fecha)}{i.comprobante && <div className="text-xs text-muted-foreground">{i.comprobante}</div>}</td>
                        <td>{i.cliente ?? '—'}</td>
                        <td>{i.producto}</td>
                        <td className="num">{i.cantidad}</td>
                        <td className="num">{pesos(i.precio_consignacion)}</td>
                        <td className="num">{pesos(i.importe)}</td>
                      </tr>
                    ))}
                  </tbody>
                </Tabla>
                <form action={facturarConsignacion} className="mt-3 flex flex-wrap items-end gap-3 print:hidden">
                  <input type="hidden" name="distribuidor_id" value={id} />
                  <input type="hidden" name="volver" value="/cuenta-corriente/a-facturar" />
                  <Campo label="Vendido hasta" ayuda="Factura todo lo vendido hasta esta fecha"><input type="date" name="hasta" defaultValue={hoy()} className="input" /></Campo>
                  <Campo label="N° de factura *"><input name="numero" required className="input" placeholder="A-0001-00001234" /></Campo>
                  <Campo label="Fecha"><input type="date" name="fecha" defaultValue={hoy()} className="input" /></Campo>
                  <Campo label="Vencimiento" ayuda="Vacío: fecha + plazo de pago"><input type="date" name="vencimiento" className="input" /></Campo>
                  <Enviar confirmar={`¿Facturar a ${g.nombre} la consignación vendida hasta la fecha indicada?`}>Facturar</Enviar>
                </form>
              </div>
            ))}
          </div>
        ) : (
          <Vacio>No hay consignación vendida sin facturar.</Vacio>
        )}
        <p className="mt-2 text-xs text-muted-foreground">
          Se factura a precio de la lista del distribuidor vigente el día de cada venta. Las ventas de consignación anteriores a esta versión ya se habían cargado como deuda al venderse y no aparecen acá.
        </p>
      </Card>
    </>
  );
}
