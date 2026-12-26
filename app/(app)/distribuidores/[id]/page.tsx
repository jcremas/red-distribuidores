import Link from 'next/link';
import { notFound } from 'next/navigation';
import { sesionInterna } from '@/lib/auth';
import { cajas, et, fecha, hoy, numero, pesos } from '@/lib/format';
import { Aviso, Badge, BotonLink, Campo, Card, Stat, Tabla, Vacio, PageHeader } from '@/components/ui';
import { Enviar } from '@/components/client';
import { FormDistribuidor } from '../FormDistribuidor';
import { guardarObjetivo, registrarActividad } from '../../acciones';

export default async function Ficha({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const { supabase } = await sesionInterna();

  const [d, saldo, stock, cc, pedidos, clientes, referidos, mensual, actividades, listas, vendedores, usuarios] = await Promise.all([
    supabase.from('distribuidores').select('*, listas_precio(nombre), perfiles!distribuidores_vendedor_fk(nombre)').eq('id', id).single(),
    supabase.from('v_saldos').select('*').eq('distribuidor_id', id).single(),
    supabase.from('v_stock_detalle').select('*').eq('distribuidor_id', id).order('producto'),
    supabase.from('cc_movimientos').select('*').eq('distribuidor_id', id).order('fecha', { ascending: false }).order('created_at', { ascending: false }).limit(8),
    supabase.from('v_pedidos').select('*').eq('distribuidor_id', id).order('numero', { ascending: false }).limit(6),
    supabase.from('clientes').select('id,razon_social,canal,localidad,origen').eq('distribuidor_id', id).order('razon_social'),
    supabase.from('referidos').select('id,nombre,estado,fecha').eq('distribuidor_id', id).order('fecha', { ascending: false }),
    supabase.from('v_mensual').select('*').eq('distribuidor_id', id).order('mes', { ascending: false }).limit(6),
    supabase.from('actividades').select('*, clientes(razon_social)').eq('distribuidor_id', id).order('fecha', { ascending: false }).limit(10),
    supabase.from('listas_precio').select('id,nombre').eq('activa', true),
    supabase.from('perfiles').select('id,nombre').in('rol', ['admin', 'vendedor']),
    supabase.from('perfiles').select('nombre,email,activo').eq('distribuidor_id', id),
  ]);
  if (!d.data) notFound();
  const D = d.data;
  const S = saldo.data;
  const st = stock.data ?? [];
  const tot = (k: string) => st.reduce((s, r) => s + Number(r[k] ?? 0), 0);

  const { data: historialListas } = await supabase.from('historial_listas_asignadas').select('*').eq('entidad', 'distribuidor').eq('distribuidor_id', id).order('fecha', { ascending: false }).limit(20);

  return (
    <>
      <PageHeader sobre="Red de Distribuidores"
        titulo={D.razon_social}
        sub={[D.tipo === 'revendedor_directo' && 'Revendedor directo (no suma stock a la red)', D.zona, D.localidad, D.contacto && `Contacto: ${D.contacto}`, D.telefono].filter(Boolean).join(' · ')}
        acciones={
          <>
            <BotonLink href={`/pedidos?nuevo=1&d=${id}`}>Nuevo pedido</BotonLink>
            <BotonLink href={`/cuenta-corriente?d=${id}`} variante="secundario">Cuenta corriente</BotonLink>
            <BotonLink href="#editar" variante="secundario">Editar datos</BotonLink>
          </>
        }
      />
      <Aviso sp={sp} />

      <div className="grid gap-3 sm:grid-cols-3 xl:grid-cols-6 [&>*]:min-w-0">
        <Stat label="Saldo" valor={pesos(S?.saldo)} href={`/cuenta-corriente?d=${id}`} />
        <Stat label="Vencido" valor={pesos(S?.vencido)} tono={Number(S?.vencido) > 0 ? 'alerta' : 'ok'} />
        <Stat label="Crédito disponible" valor={pesos(S?.credito_disponible)} tono={Number(S?.credito_disponible) < 0 ? 'alerta' : 'neutro'} detalle={`Límite ${pesos(D.limite_credito)} · ${D.dias_pago} días`} />
        <Stat label="Stock" valor={`${numero(tot('total'))} u.`} detalle={`${numero(tot('firme'))} firme · ${numero(tot('consignacion'))} consig.`} />
        <Stat label="Consignación" valor={pesos(tot('valor_consignacion'))} />
        <Stat label="Sell-out 30 días" valor={`${numero(tot('vendidas_30d'))} u.`} />
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-2 [&>*]:min-w-0">
        <Card titulo="Stock por producto" acciones={<Link href={`/stock?d=${id}`} className="link text-xs">Ver detalle</Link>}>
          <Tabla>
            <thead><tr><th>Producto</th><th className="num">Firme</th><th className="num">Consig.</th><th className="num">Total</th><th className="num">Venta 30d</th><th className="num">Cobertura</th></tr></thead>
            <tbody>
              {st.map((r) => (
                <tr key={r.producto_id}>
                  <td>{r.producto}</td>
                  <td className="num">{r.firme}</td>
                  <td className="num">{r.consignacion}</td>
                  <td className="num font-medium">{cajas(r.total, r.unidades_por_caja)}</td>
                  <td className="num">{r.vendidas_30d}</td>
                  <td className={`num ${r.dias_cobertura !== null && r.dias_cobertura < r.cobertura_objetivo_dias / 2 ? 'text-destructive' : ''}`}>
                    {r.dias_cobertura === null ? '—' : `${r.dias_cobertura} d`}
                  </td>
                </tr>
              ))}
            </tbody>
          </Tabla>
          {!st.length && <Vacio>Sin stock registrado.</Vacio>}
        </Card>

        <Card titulo="Últimos movimientos de cuenta" acciones={<Link href={`/cuenta-corriente?d=${id}`} className="link text-xs">Ver cuenta completa</Link>}>
          <Tabla>
            <thead><tr><th>Fecha</th><th>Concepto</th><th className="num">Importe</th><th>Vence</th></tr></thead>
            <tbody>
              {cc.data?.map((m) => (
                <tr key={m.id}>
                  <td>{fecha(m.fecha)}</td>
                  <td>{et(m.tipo)}<div className="max-w-xs truncate text-xs text-muted-foreground">{m.descripcion}</div></td>
                  <td className={`num ${m.importe < 0 ? 'text-success' : ''}`}>{pesos(m.importe)}</td>
                  <td>{fecha(m.vencimiento)}</td>
                </tr>
              ))}
            </tbody>
          </Tabla>
          {!cc.data?.length && <Vacio>Sin movimientos.</Vacio>}
        </Card>

        <Card titulo="Evolución mensual (unidades)">
          <Tabla>
            <thead><tr><th>Mes</th><th className="num">Compras (sell-in)</th><th className="num">Ventas (sell-out)</th><th className="num">Objetivo</th><th className="num">Avance</th></tr></thead>
            <tbody>
              {mensual.data?.map((m) => (
                <tr key={m.mes}>
                  <td>{m.mes.slice(5, 7)}/{m.mes.slice(0, 4)}</td>
                  <td className="num">{m.sell_in}</td>
                  <td className="num">{m.sell_out}</td>
                  <td className="num">{m.objetivo ?? '—'}</td>
                  <td className="num">{m.objetivo ? `${Math.round((100 * m.sell_in) / m.objetivo)}%` : '—'}</td>
                </tr>
              ))}
            </tbody>
          </Tabla>
          <form action={guardarObjetivo} className="mt-4 flex flex-wrap items-end gap-2 border-t border-border pt-4">
            <input type="hidden" name="distribuidor_id" value={id} />
            <Campo label="Mes"><input type="month" name="mes" required defaultValue={hoy().slice(0, 7)} className="input" /></Campo>
            <Campo label="Objetivo (unidades)"><input type="number" name="unidades_objetivo" min={0} required className="input w-36" /></Campo>
            <Enviar variante="secundario">Fijar objetivo</Enviar>
          </form>
        </Card>

        <Card titulo="Pedidos recientes" acciones={<Link href={`/pedidos?d=${id}`} className="link text-xs">Ver todos</Link>}>
          <Tabla>
            <thead><tr><th>#</th><th>Fecha</th><th>Tipo</th><th>Estado</th><th className="num">Unidades</th><th className="num">Total</th></tr></thead>
            <tbody>
              {pedidos.data?.map((p) => (
                <tr key={p.id}>
                  <td><Link href={`/pedidos/${p.id}`} className="link">#{p.numero}</Link></td>
                  <td>{fecha(p.fecha)}</td>
                  <td><Badge estado={p.modalidad}>{et(p.modalidad)}</Badge></td>
                  <td><Badge estado={p.estado}>{et(p.estado)}</Badge></td>
                  <td className="num">{p.unidades}</td>
                  <td className="num">{pesos(p.total)}</td>
                </tr>
              ))}
            </tbody>
          </Tabla>
          {!pedidos.data?.length && <Vacio>Sin pedidos.</Vacio>}
        </Card>

        <Card titulo={`Clientes (${clientes.data?.length ?? 0})`} acciones={<Link href={`/clientes?d=${id}`} className="link text-xs">Ver todos</Link>}>
          <ul className="divide-y divide-border text-sm">
            {clientes.data?.slice(0, 8).map((c) => (
              <li key={c.id} className="flex justify-between py-2">
                <span>{c.razon_social} <span className="text-muted-foreground">· {et(c.canal)} · {c.localidad}</span></span>
                {c.origen === 'referido' && <Badge tono="vino">Referido</Badge>}
              </li>
            ))}
          </ul>
          {!clientes.data?.length && <Vacio>Sin clientes cargados.</Vacio>}
          {!!referidos.data?.length && (
            <div className="mt-4 border-t border-border pt-3 text-sm">
              <div className="mb-2 text-xs font-medium uppercase text-muted-foreground">Referidos enviados</div>
              {referidos.data.map((r) => (
                <div key={r.id} className="flex justify-between py-1">
                  <span>{r.nombre}</span>
                  <Badge estado={r.estado}>{et(r.estado)}</Badge>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card titulo="Actividades (visitas, degustaciones, capacitaciones)">
          <form action={registrarActividad} className="mb-4 flex flex-wrap items-end gap-2">
            <input type="hidden" name="distribuidor_id" value={id} />
            <Campo label="Fecha"><input type="date" name="fecha" defaultValue={hoy()} className="input" /></Campo>
            <Campo label="Tipo">
              <select name="tipo" className="input">
                {['visita', 'degustacion', 'capacitacion', 'llamada', 'evento', 'otro'].map((t) => <option key={t} value={t}>{t[0].toUpperCase() + t.slice(1)}</option>)}
              </select>
            </Campo>
            <Campo label="Cliente (opcional)">
              <select name="cliente_id" className="input w-44">
                <option value="">—</option>
                {clientes.data?.map((c) => <option key={c.id} value={c.id}>{c.razon_social}</option>)}
              </select>
            </Campo>
            <Campo label="Descripción" className="min-w-52 flex-1"><input name="descripcion" required className="input w-full" /></Campo>
            <Enviar variante="secundario">Registrar</Enviar>
          </form>
          <ul className="space-y-2 text-sm">
            {actividades.data?.map((a) => (
              <li key={a.id}>
                <span className="text-muted-foreground">{fecha(a.fecha)}</span> · <span className="font-medium capitalize">{a.tipo}</span>
                {a.clientes && <> · {(a.clientes as { razon_social: string }).razon_social}</>} — {a.descripcion}
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <Card titulo="Historial de listas de precios" className="mt-6">
        {historialListas?.length ? (
          <Tabla>
            <thead><tr><th>Fecha</th><th>Tenía</th><th>Pasó a</th></tr></thead>
            <tbody>
              {historialListas.map((h) => (
                <tr key={h.id}>
                  <td>{fecha(h.fecha)}</td>
                  <td>{h.lista_anterior ? <Link href={`/listas/${h.lista_anterior}`} className="link">{h.nombre_anterior ?? 'Lista'}</Link> : <span className="text-muted-foreground">—</span>}</td>
                  <td>{h.lista_nueva ? <Link href={`/listas/${h.lista_nueva}`} className="link">{h.nombre_nuevo ?? 'Lista'}</Link> : <span className="text-muted-foreground">Sin lista</span>}</td>
                </tr>
              ))}
            </tbody>
          </Tabla>
        ) : <p className="text-sm text-muted-foreground">Sin cambios de lista registrados.</p>}
        <p className="mt-2 text-xs text-muted-foreground">
          Las listas para sus clientes (vinotecas, supermercados…) están en <Link href={`/listas-clientes?d=${id}`} className="link">Listas para clientes</Link>.
        </p>
      </Card>

      <div id="editar" className="scroll-mt-4" />
      <Card titulo="Editar datos del distribuidor" className="mt-6">
        <div className="mb-4 text-sm text-muted-foreground">
          Usuarios con acceso al portal:{' '}
          {usuarios.data?.length ? usuarios.data.map((u) => `${u.nombre} (${u.email})${u.activo ? '' : ' [inactivo]'}`).join(', ') : <>ninguno — <Link className="link" href="/usuarios">crear usuario</Link></>}
        </div>
        <FormDistribuidor d={D} listas={listas.data ?? []} vendedores={vendedores.data ?? []} />
      </Card>
    </>
  );
}
