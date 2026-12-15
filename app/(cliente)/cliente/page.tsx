import Link from 'next/link';
import { sesionCliente } from '@/lib/auth';
import { fecha, hoy, numero, pesos } from '@/lib/format';
import { beneficio, type CompraCliente, type PromoCliente } from '@/lib/portal';
import { BotonLink, Card, PageHeader, Stat, Tabla, Vacio } from '@/components/ui';

export default async function InicioCliente() {
  const { supabase, perfil, cliente } = await sesionCliente();
  const h = hoy();
  const mes = h.slice(0, 7) + '-01';
  const hace90 = new Date(Date.now() - 90 * 86400000).toISOString().slice(0, 10);
  const [{ data: compras }, { data: promos }, { count: enCurso }] = await Promise.all([
    supabase.rpc('compras_cliente', { p_desde: hace90 }),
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
      <PageHeader
        titulo={`Hola, ${perfil.nombre.split(' ')[0]}`}
        sub={cliente.nombre_fantasia || cliente.razon_social}
        acciones={
          <>
            <BotonLink href="/cliente/pedidos/nuevo">Hacer pedido</BotonLink>
            <BotonLink href="/cliente/catalogo" variante="secundario">Ver catálogo y precios</BotonLink>
          </>
        }
      />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Compras del mes" valor={`${numero(delMes.reduce((s, c) => s + c.cantidad, 0))} u.`} detalle={pesos(total(delMes))} href="/cliente/compras" />
        <Stat label="Últimos 90 días" valor={`${numero(C.reduce((s, c) => s + c.cantidad, 0))} u.`} detalle={pesos(total(C))} href="/cliente/compras" />
        <Stat label="Pedidos en curso" valor={numero(enCurso ?? 0)} href="/cliente/pedidos" />
        <Stat label="Última compra" valor={ultimas[0] ? fecha(ultimas[0].fecha) : '—'} detalle={ultimas[0]?.comprobante ?? undefined} />
      </div>
      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Card titulo="Tu distribuidor">
          <div className="space-y-1 text-sm">
            <div className="text-base font-medium">{cliente.distribuidor}</div>
            {cliente.distribuidor_contacto && <div>{cliente.distribuidor_contacto}</div>}
            {cliente.distribuidor_telefono && (
              <div><a className="link" href={`tel:${cliente.distribuidor_telefono.replace(/[^\d+]/g, '')}`}>{cliente.distribuidor_telefono}</a></div>
            )}
            {cliente.distribuidor_email && <div><a className="link" href={`mailto:${cliente.distribuidor_email}`}>{cliente.distribuidor_email}</a></div>}
            <p className="pt-2 text-xs text-neutral-500">Tus pedidos los revisa la bodega y te los confirma y entrega tu distribuidor.</p>
          </div>
        </Card>
        <Card titulo="Promociones vigentes" acciones={<Link href="/cliente/promociones" className="link text-xs">Ver todas</Link>}>
          {P.length ? (
            <ul className="space-y-3 text-sm">
              {P.slice(0, 4).map((p) => (
                <li key={p.campana_id}>
                  <div className="font-medium">{p.nombre} · {beneficio(p)}</div>
                  <div className="text-neutral-500">{p.productos ?? 'Todos los productos'} · hasta {fecha(p.hasta)}</div>
                </li>
              ))}
            </ul>
          ) : (
            <Vacio>No hay promociones vigentes.</Vacio>
          )}
        </Card>
        <Card titulo="Últimas compras" acciones={<Link href="/cliente/compras" className="link text-xs">Ver todas</Link>}>
          {ultimas.length ? (
            <Tabla>
              <thead><tr><th>Fecha</th><th>Comprobante</th><th className="num">Unid.</th><th className="num">Importe</th></tr></thead>
              <tbody>
                {ultimas.map((u, i) => (
                  <tr key={i}><td>{fecha(u.fecha)}</td><td>{u.comprobante ?? '—'}</td><td className="num">{numero(u.unidades)}</td><td className="num">{u.importe ? pesos(u.importe) : '—'}</td></tr>
                ))}
              </tbody>
            </Tabla>
          ) : (
            <Vacio>Todavía no hay compras registradas.</Vacio>
          )}
        </Card>
      </div>
    </>
  );
}
