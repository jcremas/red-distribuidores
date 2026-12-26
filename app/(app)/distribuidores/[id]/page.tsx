import Link from 'next/link';
import { notFound } from 'next/navigation';
import { sesionInterna } from '@/lib/auth';
import { cajas, et, fecha, hoy, numero, pesos } from '@/lib/format';
import type { ReactNode } from 'react';
import { Plus } from 'lucide-react';
import { Aviso } from '@/components/ui';
import { BOTON, Encabezado, Panel, Vacio } from '@/components/svi/pagina';
import { Kpi } from '@/components/svi/kpi';
import { Insignia } from '@/components/svi/insignias';
import { tonoEstado } from '@/components/svi/tonos';
import { EnviarSvi } from '@/components/svi/enviar';
import { Campo } from '@/components/svi/hoja';
import { FormDistribuidor } from '../FormDistribuidor';
import { guardarObjetivo, registrarActividad } from '../../acciones';

// Tabla en PC y renglones en el celular, dentro de un Panel
function TablaOLista({ tabla, lista }: { tabla: ReactNode; lista: ReactNode }) {
  return (
    <>
      <div className="-mx-5 hidden overflow-x-auto md:block">{tabla}</div>
      <ul className="-mx-5 divide-y divide-border border-y border-border md:hidden">{lista}</ul>
    </>
  );
}
const enlaceChico = 'text-sm font-medium text-primary hover:underline';
const renglon = 'flex items-center gap-3 px-5 py-2.5 text-sm';
const caja = 'h-11 w-full rounded-lg border border-border bg-card px-3 text-sm text-foreground md:h-9';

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

  const cobertura = (r: { dias_cobertura: number | null; cobertura_objetivo_dias: number }) => ({
    texto: r.dias_cobertura === null ? '—' : `${r.dias_cobertura} d`,
    bajo: r.dias_cobertura !== null && r.dias_cobertura < r.cobertura_objetivo_dias / 2,
  });

  return (
    <div className="font-svi">
      <Link href="/distribuidores" className="mb-3 inline-flex min-h-[44px] items-center text-sm font-medium text-primary hover:underline md:min-h-0">← Distribuidores</Link>
      <Encabezado sobre="Red de Distribuidores"
        titulo={D.razon_social}
        bajada={[D.tipo === 'revendedor_directo' && 'Revendedor directo (no suma stock a la red)', D.zona, D.localidad, D.contacto && `Contacto: ${D.contacto}`, D.telefono].filter(Boolean).join(' · ')}
        acciones={
          <>
            <Link href={`/cuenta-corriente?d=${id}`} className={BOTON.borde}>Cuenta corriente</Link>
            <a href="#editar" className={BOTON.borde}>Editar datos</a>
            <Link href={`/pedidos?nuevo=1&d=${id}`} className={BOTON.primario}><Plus className="h-4 w-4" aria-hidden />Nuevo pedido</Link>
          </>
        } />
      <Aviso sp={sp} />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6 [&>*]:min-w-0">
        <Kpi etiqueta="Saldo" valor={pesos(S?.saldo)} href={`/cuenta-corriente?d=${id}`} />
        <Kpi etiqueta="Vencido" valor={pesos(S?.vencido)} tono={Number(S?.vencido) > 0 ? 'peligro' : 'ok'} orden={1} />
        <Kpi etiqueta="Crédito disponible" valor={pesos(S?.credito_disponible)} tono={Number(S?.credito_disponible) < 0 ? 'peligro' : 'neutro'} detalle={`Límite ${pesos(D.limite_credito)} · ${D.dias_pago} días`} orden={2} />
        <Kpi etiqueta="Stock" valor={numero(tot('total'))} unidad="u." detalle={`${numero(tot('firme'))} firme · ${numero(tot('consignacion'))} consig.`} orden={3} />
        <Kpi etiqueta="Consignación" valor={pesos(tot('valor_consignacion'))} orden={4} />
        <Kpi etiqueta="Sell-out 30 días" valor={numero(tot('vendidas_30d'))} unidad="u." orden={5} />
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-2 [&>*]:min-w-0">
        <Panel titulo="Stock por producto" accion={<Link href={`/stock?d=${id}`} className={enlaceChico}>Ver detalle</Link>}>
          {st.length ? (
            <TablaOLista
              tabla={
                <table className="tabla w-full text-sm">
                  <thead><tr><th>Producto</th><th className="num">Firme</th><th className="num">Consig.</th><th className="num">Total</th><th className="num">Venta 30d</th><th className="num">Cobertura</th></tr></thead>
                  <tbody>
                    {st.map((r) => (
                      <tr key={r.producto_id}>
                        <td>{r.producto}</td>
                        <td className="num">{numero(r.firme)}</td>
                        <td className="num">{numero(r.consignacion)}</td>
                        <td className="num font-medium">{cajas(r.total, r.unidades_por_caja)}</td>
                        <td className="num">{numero(r.vendidas_30d)}</td>
                        <td className={`num ${cobertura(r).bajo ? 'text-destructive' : ''}`}>{cobertura(r).texto}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              }
              lista={st.map((r) => (
                <li key={r.producto_id} className={renglon}>
                  <span className="min-w-0 flex-1"><span className="block truncate font-medium">{r.producto}</span>
                    <span className="block text-xs text-muted-foreground">Firme {numero(r.firme)} · consig. {numero(r.consignacion)} · venta 30d {numero(r.vendidas_30d)}</span></span>
                  <span className="text-right"><span className="block font-medium tabular-nums">{cajas(r.total, r.unidades_por_caja)}</span>
                    <span className={`block text-xs ${cobertura(r).bajo ? 'text-destructive' : 'text-muted-foreground'}`}>{cobertura(r).texto}</span></span>
                </li>
              ))} />
          ) : <Vacio titulo="Sin stock registrado" />}
        </Panel>

        <Panel titulo="Últimos movimientos de cuenta" accion={<Link href={`/cuenta-corriente?d=${id}`} className={enlaceChico}>Ver cuenta completa</Link>}>
          {cc.data?.length ? (
            <ul className="-mx-5 divide-y divide-border border-y border-border">
              {cc.data.map((m) => (
                <li key={m.id} className={renglon}>
                  <span className="min-w-0 flex-1"><span className="block font-medium">{et(m.tipo)}</span>
                    <span className="block truncate text-xs text-muted-foreground">{fecha(m.fecha)}{m.vencimiento ? ` · vence ${fecha(m.vencimiento)}` : ''}{m.descripcion ? ` · ${m.descripcion}` : ''}</span></span>
                  <span className={`font-medium tabular-nums ${m.importe < 0 ? 'text-success' : ''}`}>{pesos(m.importe)}</span>
                </li>
              ))}
            </ul>
          ) : <Vacio titulo="Sin movimientos" />}
        </Panel>

        <Panel titulo="Evolución mensual" bajada="Unidades compradas (sell-in) y vendidas (sell-out) contra el objetivo">
          {mensual.data?.length ? (
            <TablaOLista
              tabla={
                <table className="tabla w-full text-sm">
                  <thead><tr><th>Mes</th><th className="num">Compras (sell-in)</th><th className="num">Ventas (sell-out)</th><th className="num">Objetivo</th><th className="num">Avance</th></tr></thead>
                  <tbody>
                    {mensual.data.map((m) => (
                      <tr key={m.mes}>
                        <td className="tabular-nums">{m.mes.slice(5, 7)}/{m.mes.slice(0, 4)}</td>
                        <td className="num">{numero(m.sell_in)}</td>
                        <td className="num">{numero(m.sell_out)}</td>
                        <td className="num">{m.objetivo ?? '—'}</td>
                        <td className="num">{m.objetivo ? `${Math.round((100 * m.sell_in) / m.objetivo)}%` : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              }
              lista={mensual.data.map((m) => (
                <li key={m.mes} className={renglon}>
                  <span className="w-16 shrink-0 font-medium tabular-nums">{m.mes.slice(5, 7)}/{m.mes.slice(0, 4)}</span>
                  <span className="min-w-0 flex-1 text-xs text-muted-foreground">Compró {numero(m.sell_in)} · vendió {numero(m.sell_out)}{m.objetivo ? ` · objetivo ${m.objetivo}` : ''}</span>
                  <span className="font-medium tabular-nums">{m.objetivo ? `${Math.round((100 * m.sell_in) / m.objetivo)}%` : '—'}</span>
                </li>
              ))} />
          ) : <Vacio titulo="Sin meses con movimiento" />}
          <form action={guardarObjetivo} className="mt-4 grid gap-3 border-t border-border pt-4 sm:grid-cols-[auto_auto_auto] sm:items-end">
            <input type="hidden" name="distribuidor_id" value={id} />
            <Campo etiqueta="Mes"><input type="month" name="mes" required defaultValue={hoy().slice(0, 7)} className={caja} /></Campo>
            <Campo etiqueta="Objetivo (unidades)"><input type="number" name="unidades_objetivo" min={0} required inputMode="numeric" className={caja} /></Campo>
            <div><EnviarSvi variante="borde">Fijar objetivo</EnviarSvi></div>
          </form>
        </Panel>

        <Panel titulo="Pedidos recientes" accion={<Link href={`/pedidos?d=${id}`} className={enlaceChico}>Ver todos</Link>}>
          {pedidos.data?.length ? (
            <ul className="-mx-5 divide-y divide-border border-y border-border">
              {pedidos.data.map((p) => (
                <li key={p.id}>
                  <Link href={`/pedidos/${p.id}`} className={`${renglon} hover:bg-accent/50`}>
                    <span className="min-w-0 flex-1"><span className="block font-medium">#{p.numero} · {fecha(p.fecha)}</span>
                      <span className="mt-0.5 flex flex-wrap gap-1.5"><Insignia tono={tonoEstado(p.modalidad)}>{et(p.modalidad)}</Insignia><Insignia tono={tonoEstado(p.estado)}>{et(p.estado)}</Insignia></span></span>
                    <span className="text-right"><span className="block font-medium tabular-nums">{pesos(p.total)}</span><span className="block text-xs text-muted-foreground">{numero(p.unidades)} u.</span></span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : <Vacio titulo="Sin pedidos" />}
        </Panel>

        <Panel titulo={`Clientes (${clientes.data?.length ?? 0})`} accion={<Link href={`/clientes?d=${id}`} className={enlaceChico}>Ver todos</Link>}>
          {clientes.data?.length ? (
            <ul className="divide-y divide-border text-sm">
              {clientes.data.slice(0, 8).map((c) => (
                <li key={c.id} className="flex items-center justify-between gap-2 py-2">
                  <span className="min-w-0">{c.razon_social} <span className="text-muted-foreground">· {et(c.canal)} · {c.localidad}</span></span>
                  {c.origen === 'referido' && <Insignia tono="info">Referido</Insignia>}
                </li>
              ))}
            </ul>
          ) : <Vacio titulo="Sin clientes cargados" />}
          {!!referidos.data?.length && (
            <div className="mt-4 border-t border-border pt-3 text-sm">
              <div className="mb-2 text-[11px] font-medium uppercase tracking-[0.1em] text-muted-foreground">Referidos enviados</div>
              {referidos.data.map((r) => (
                <div key={r.id} className="flex items-center justify-between gap-2 py-1">
                  <span>{r.nombre}</span>
                  <Insignia tono={tonoEstado(r.estado)}>{et(r.estado)}</Insignia>
                </div>
              ))}
            </div>
          )}
        </Panel>

        <Panel titulo="Actividades" bajada="Visitas, degustaciones, capacitaciones">
          <form action={registrarActividad} className="mb-4 grid gap-3 sm:grid-cols-2">
            <input type="hidden" name="distribuidor_id" value={id} />
            <Campo etiqueta="Fecha"><input type="date" name="fecha" defaultValue={hoy()} className={caja} /></Campo>
            <Campo etiqueta="Tipo">
              <select name="tipo" className={caja}>
                {['visita', 'degustacion', 'capacitacion', 'llamada', 'evento', 'otro'].map((t) => <option key={t} value={t}>{t[0].toUpperCase() + t.slice(1)}</option>)}
              </select>
            </Campo>
            <Campo etiqueta="Cliente (opcional)">
              <select name="cliente_id" className={caja}>
                <option value="">—</option>
                {clientes.data?.map((c) => <option key={c.id} value={c.id}>{c.razon_social}</option>)}
              </select>
            </Campo>
            <Campo etiqueta="Descripción"><input name="descripcion" required className={caja} /></Campo>
            <div className="sm:col-span-2"><EnviarSvi variante="borde">Registrar</EnviarSvi></div>
          </form>
          {actividades.data?.length ? (
            <ul className="space-y-2 text-sm">
              {actividades.data.map((a) => (
                <li key={a.id}>
                  <span className="tabular-nums text-muted-foreground">{fecha(a.fecha)}</span> · <span className="font-medium capitalize">{a.tipo}</span>
                  {a.clientes && <> · {(a.clientes as { razon_social: string }).razon_social}</>} — {a.descripcion}
                </li>
              ))}
            </ul>
          ) : <Vacio titulo="Sin actividades registradas" />}
        </Panel>
      </div>

      <Panel titulo="Historial de listas de precios" className="mt-6">
        {historialListas?.length ? (
          <ul className="divide-y divide-border">
            {historialListas.map((h) => (
              <li key={h.id} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 py-2.5 text-sm">
                <span className="w-24 shrink-0 tabular-nums text-muted-foreground">{fecha(h.fecha)}</span>
                <span>{h.lista_anterior ? <Link href={`/listas/${h.lista_anterior}`} className="link">{h.nombre_anterior ?? 'Lista'}</Link> : <span className="text-muted-foreground">—</span>}</span>
                <span aria-hidden className="text-muted-foreground">→</span><span className="sr-only">pasó a</span>
                <span className="font-medium">{h.lista_nueva ? <Link href={`/listas/${h.lista_nueva}`} className="link">{h.nombre_nuevo ?? 'Lista'}</Link> : <span className="font-normal text-muted-foreground">Sin lista</span>}</span>
              </li>
            ))}
          </ul>
        ) : <Vacio titulo="Sin cambios de lista registrados" />}
        <p className="mt-3 text-xs text-muted-foreground">
          Las listas para sus clientes (vinotecas, supermercados…) están en <Link href={`/listas-clientes?d=${id}`} className="link">Listas para clientes</Link>.
        </p>
      </Panel>

      <div id="editar" className="scroll-mt-4" />
      <Panel titulo="Editar datos del distribuidor" className="mt-6"
        bajada={undefined}>
        <div className="mb-4 text-sm text-muted-foreground">
          Usuarios con acceso al portal:{' '}
          {usuarios.data?.length ? usuarios.data.map((u) => `${u.nombre} (${u.email})${u.activo ? '' : ' [inactivo]'}`).join(', ') : <>ninguno — <Link className="link" href="/usuarios">crear usuario</Link></>}
        </div>
        <FormDistribuidor d={D} listas={listas.data ?? []} vendedores={vendedores.data ?? []} />
      </Panel>
    </div>
  );
}
