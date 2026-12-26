import { traerTodo } from '@/lib/traer-todo';
import Link from 'next/link';
import { sesionCliente } from '@/lib/auth';
import { fecha, hoy, numero, pesos, diasDesdeHoy } from '@/lib/format';
import { beneficio, type CompraCliente, type PromoCliente } from '@/lib/portal';
import { BotonLink, Vacio } from '@/components/ui';
import { Encabezado, Panel } from '@/components/svi/pagina';
import { Kpi } from '@/components/svi/kpi';
import { TablaApilada } from '@/components/svi/tabla-apilada';

export default async function ResumenCliente() {
  const { supabase, perfil, cliente } = await sesionCliente();
  const h = hoy();
  const mes = h.slice(0, 7) + '-01';
  const hace90 = diasDesdeHoy(-90);
  // compras en tandas (como Mis compras): con más de 1000 renglones en 90 días los totales quedaban cortados
  const [compras, { data: promos }, { count: enCurso }] = await Promise.all([
    traerTodo<CompraCliente>(() => supabase.rpc('compras_cliente', { p_desde: hace90 }).order('fecha').order('venta_id').order('producto_id').order('cantidad')),
    supabase.rpc('promos_cliente'),
    supabase.from('pedidos_cliente').select('id', { count: 'exact', head: true }).in('estado', ['enviado', 'derivado', 'confirmado']),
  ]);
  const C = (compras ?? []) as CompraCliente[];
  const P = ((promos ?? []) as PromoCliente[]).filter((p) => p.desde <= h);
  const delMes = C.filter((c) => c.fecha >= mes);
  const total = (xs: CompraCliente[]) => xs.reduce((s, c) => s + c.cantidad * Number(c.precio_venta ?? 0), 0);
  // últimas compras, un renglón por comprobante
  const porVenta = new Map<string, { fecha: string; comprobante: string | null; unidades: number; importe: number }>();
  for (const c of C) {
    const v = porVenta.get(c.venta_id) ?? { fecha: c.fecha, comprobante: c.comprobante, unidades: 0, importe: 0 };
    v.unidades += c.cantidad;
    v.importe += c.cantidad * Number(c.precio_venta ?? 0);
    porVenta.set(c.venta_id, v);
  }
  const ultimas = [...porVenta.values()].slice(0, 5);

  return (
    <>
      <Encabezado sobre="Portal de clientes"
        titulo="Mi resumen"
        bajada={cliente.nombre_fantasia || cliente.razon_social}
        acciones={
          <>
            <BotonLink href="/cliente">Hacer pedido</BotonLink>
            <BotonLink href="/cliente/pedidos" variante="secundario">Mis pedidos</BotonLink>
          </>
        }
      />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi etiqueta="Compras del mes" valor={`${numero(delMes.reduce((s, c) => s + c.cantidad, 0))} u.`} detalle={pesos(total(delMes))} href="/cliente/compras" />
        <Kpi etiqueta="Últimos 90 días" valor={`${numero(C.reduce((s, c) => s + c.cantidad, 0))} u.`} detalle={pesos(total(C))} href="/cliente/compras" />
        <Kpi etiqueta="Pedidos en curso" valor={numero(enCurso ?? 0)} href="/cliente/pedidos" />
        <Kpi etiqueta="Última compra" valor={ultimas[0] ? fecha(ultimas[0].fecha) : '—'} detalle={ultimas[0]?.comprobante ?? undefined} />
      </div>
      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Panel titulo="Tu distribuidor">
          <div className="space-y-1 text-sm">
            <div className="text-base font-medium">{cliente.distribuidor}</div>
            {cliente.distribuidor_contacto && <div>{cliente.distribuidor_contacto}</div>}
            {cliente.distribuidor_telefono && (
              <div><a className="link" href={`tel:${cliente.distribuidor_telefono.replace(/[^\d+]/g, '')}`}>{cliente.distribuidor_telefono}</a></div>
            )}
            {cliente.distribuidor_email && <div><a className="link" href={`mailto:${cliente.distribuidor_email}`}>{cliente.distribuidor_email}</a></div>}
            <p className="pt-2 text-xs text-muted-foreground">Tus pedidos los revisa la bodega y te los confirma y entrega tu distribuidor.</p>
          </div>
        </Panel>
        <Panel titulo="Promociones vigentes" accion={<Link href="/cliente/promociones" className="link text-xs">Ver todas</Link>}>
          {P.length ? (
            <ul className="space-y-3 text-sm">
              {P.slice(0, 4).map((p) => (
                <li key={p.campana_id}>
                  <div className="font-medium">{p.nombre} · {beneficio(p)}</div>
                  <div className="text-muted-foreground">{p.productos ?? 'Todos los productos'} · hasta {fecha(p.hasta)}</div>
                </li>
              ))}
            </ul>
          ) : (
            <Vacio>No hay promociones vigentes.</Vacio>
          )}
        </Panel>
        <Panel titulo="Últimas compras" accion={<Link href="/cliente/compras" className="link text-xs">Ver todas</Link>}>
          {ultimas.length ? (
            <TablaApilada>
              <thead><tr><th>Fecha</th><th>Comprobante</th><th className="num">Unid.</th><th className="num">Importe</th></tr></thead>
              <tbody>
                {ultimas.map((u, i) => (
                  <tr key={i}><td>{fecha(u.fecha)}</td><td>{u.comprobante ?? '—'}</td><td className="num">{numero(u.unidades)}</td><td className="num">{u.importe ? pesos(u.importe) : '—'}</td></tr>
                ))}
              </tbody>
            </TablaApilada>
          ) : (
            <Vacio>Todavía no hay compras registradas.</Vacio>
          )}
        </Panel>
      </div>
    </>
  );
}
