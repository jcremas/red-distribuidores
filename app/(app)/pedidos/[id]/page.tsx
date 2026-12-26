import Link from 'next/link';
import { notFound } from 'next/navigation';
import { sesion } from '@/lib/auth';
import { cajas, et, fecha, hoy, pesos, nf } from '@/lib/format';
import { Aviso } from '@/components/ui';
import { Enviar, Imprimir } from '@/components/client';
import { BOTON, Encabezado, Panel } from '@/components/svi/pagina';
import { Insignia } from '@/components/svi/insignias';
import { tonoEstado } from '@/components/svi/tonos';
import { EnviarSvi } from '@/components/svi/enviar';
import { Campo } from '@/components/svi/hoja';
import { agregarCargoPedido, avanzarEnvio, cambiarEstadoPedido, entregarPedido, facturarPedido, guardarEnvio, quitarCargoPedido, quitarItemPedido, responderPropuesta, responderSinStock } from '../../acciones';
import { BotonValor } from '@/components/boton-valor';
import { RecorridoPedido } from '@/components/svi/seguimiento';
import { VaciarCarritoGuardado } from '@/components/tienda/confirmar';
import { seguimientoDistribuidor, siguientePasoInterno } from '@/lib/seguimiento';
import { claveCarritoRed } from '../tienda/datos';

const caja = 'h-11 w-full rounded-lg border border-border bg-card px-3 text-sm text-foreground md:h-9';
const formGrilla = 'grid gap-3 sm:grid-cols-2 lg:grid-cols-3 lg:items-end';

export default async function Pedido({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const { supabase, interno } = await sesion();
  const [{ data: p }, { data: items }, { data: factura }] = await Promise.all([
    supabase.from('v_pedidos').select('*').eq('id', id).single(),
    supabase.from('pedido_items').select('*, productos(sku,nombre,unidades_por_caja), campanas(nombre)').eq('pedido_id', id),
    supabase.from('cc_movimientos').select('id,comprobante,fecha,vencimiento,importe').eq('pedido_id', id).eq('tipo', 'factura').maybeSingle(),
  ]);
  if (!p) notFound();
  const [{ data: depositos }, { data: depsRed }] = await Promise.all([
    interno ? supabase.from('depositos').select('id,nombre').eq('activo', true).order('tipo').order('nombre') : Promise.resolve({ data: [] as { id: string; nombre: string }[] }),
    supabase.rpc('depositos_red'),
  ]);
  type Envio = { id?: string; envio_id?: string; numero: number; transportista: string; estado: string; fecha: string; remito: string | null; seguimiento: string | null; costo_estimado?: number | null; factura?: string | null };
  const [{ data: cargos }, { data: vinculo }, { data: enviosData }, { data: transportistas }] = await Promise.all([
    supabase.from('pedido_cargos').select('id,tipo,concepto,importe,automatico').eq('pedido_id', id).order('created_at'),
    supabase.from('pedidos').select('pedido_cliente_id, pedidos_cliente(numero, clientes(razon_social))').eq('id', id).maybeSingle(),
    interno
      ? supabase.from('v_envios').select('id,numero,transportista,estado,fecha,remito,seguimiento,costo_estimado,factura').eq('pedido_id', id).order('numero')
      : supabase.rpc('envios_seguimiento', { p_pedidos: [id] }),
    interno ? supabase.from('proveedores').select('id,razon_social').eq('transportista', true).eq('activo', true).order('razon_social') : Promise.resolve({ data: [] }),
  ]);
  const envios = (enviosData ?? []) as Envio[];
  const totalCargos = (cargos ?? []).reduce((a, c) => a + Number(c.importe), 0);
  const totalFactura = Number(p.total) + totalCargos;
  const vc = vinculo as unknown as { pedido_cliente_id: string | null; pedidos_cliente: { numero: number; clientes: { razon_social: string } | null } | null } | null;
  const { data: lotesBot } = p.estado === 'entregado' && p.deposito_id ? await supabase.rpc('lotes_botella_pedido', { p_pedido: id }) : { data: null };
  const lotesBotella = (lotesBot ?? []) as { producto: string; lote_botella: string | null; lote_etiqueta: string | null; fecha_embotellado: string | null; botellas: number }[];
  const depNombre = (depositos ?? []).concat((depsRed ?? []) as { id: string; nombre: string }[]).find((d) => d.id === p.deposito_id)?.nombre;
  const abierto = ['solicitado', 'borrador', 'confirmado'].includes(p.estado);
  // un pedido sin stock se confirma o entrega recién cuando quedó aceptado con fecha
  const esperaRespuesta = p.sin_stock && p.estado_stock !== 'aceptado';
  const entregable = interno && abierto && !esperaRespuesta;
  const editable = entregable && !factura; // un pedido facturado no cambia sus ítems
  const facturable = interno && p.modalidad === 'firme' && ['confirmado', 'entregado'].includes(p.estado) && !factura;

  return (
    <div className="font-svi">
      <Link href="/pedidos" className="mb-3 inline-flex min-h-[44px] items-center text-sm font-medium text-primary hover:underline md:min-h-0 print:hidden">← Pedidos</Link>
      <Encabezado sobre={interno ? 'Red · Ventas' : 'Mi negocio'}
        titulo={`Pedido #${p.numero}`}
        bajada={<>{interno && <><Link className="link" href={`/distribuidores/${p.distribuidor_id}`}>{p.distribuidor}</Link> · </>}{fecha(p.fecha)}
          <span className="ml-2 inline-flex flex-wrap gap-1.5 align-middle">{p.sin_stock && <Insignia tono="vino">Sin stock</Insignia>}<Insignia tono={tonoEstado(p.modalidad)}>{et(p.modalidad)}</Insignia><Insignia tono={tonoEstado(p.estado)} punto>{et(p.estado)}</Insignia></span></>}
        acciones={<>
          {p.modalidad === 'firme' && p.estado !== 'anulado' && <Link href={`/pedidos/tienda?${new URLSearchParams({ ...(interno ? { d: p.distribuidor_id } : {}), repetir: p.id })}`} className={BOTON.borde}>Volver a pedir</Link>}
          <Imprimir />
        </>}
      />
      <Aviso sp={sp} />
      {sp.ok && <VaciarCarritoGuardado clave={claveCarritoRed(p.distribuidor_id)} enCuenta={!interno} />}
      {(() => {
        const s = seguimientoDistribuidor(p);
        const sigue = p.sin_stock && p.estado_stock !== 'aceptado' && p.estado !== 'anulado'
          ? (interno ? 'Responder si se puede tener para la fecha pedida.' : 'La bodega te responde si puede tenerlo para la fecha que pediste.')
          : siguientePasoInterno(s, 'distribuidor', p.distribuidor, interno);
        return (
          <section className="card-soft mb-6 space-y-3 p-5 print:hidden">
            <RecorridoPedido s={s} />
            {sigue && <p className="text-sm text-foreground"><span className="font-medium">Qué sigue:</span> {sigue}</p>}
          </section>
        );
      })()}
      <Panel titulo="Productos">
        <div className="-mx-5 hidden overflow-x-auto md:block">
        <table className="tabla w-full text-sm">
          <thead><tr><th>Producto</th><th className="num">Cantidad (paga)</th><th className="num">Sin cargo</th><th className="num">Precio lista (unidad)</th><th className="num">Desc.</th><th className="num">Precio neto (unidad)</th><th className="num">Subtotal</th><th>Campaña</th>{editable && <th></th>}</tr></thead>
          <tbody>
            {items?.map((i) => (
              <tr key={i.id}>
                <td>{i.productos.nombre}<div className="font-mono text-xs text-muted-foreground">{i.productos.sku}</div></td>
                <td className="num">{i.cantidad}<div className="text-xs text-muted-foreground">{cajas(i.cantidad, i.productos.unidades_por_caja)}</div></td>
                <td className="num">{i.bonificadas || '—'}</td>
                <td className="num">{pesos(i.precio_lista)}</td>
                <td className="num">{Number(i.descuento_pct) ? `${i.descuento_pct}%` : '—'}</td>
                <td className="num">{pesos(i.precio_unitario)}</td>
                <td className="num font-medium">{pesos(i.subtotal)}</td>
                <td className="text-xs">{i.campanas?.nombre}</td>
                {editable && (
                  <td>
                    <form action={quitarItemPedido}>
                      <input type="hidden" name="id" value={id} /><input type="hidden" name="item_id" value={i.id} />
                      <button className="text-xs text-muted-foreground hover:text-destructive">Quitar</button>
                    </form>
                  </td>
                )}
              </tr>
            ))}
            <tr>
              <td className="font-medium">Total</td>
              <td className="num font-medium">{p.unidades} u.</td>
              <td colSpan={4}></td>
              <td className="num text-base font-semibold">{pesos(p.total)}</td>
              <td colSpan={editable ? 2 : 1}></td>
            </tr>
          </tbody>
        </table>
        </div>
        <ul className="-mx-5 divide-y divide-border border-y border-border md:hidden">
          {items?.map((i) => (
            <li key={i.id} className="flex items-start gap-3 px-5 py-3 text-sm">
              <span className="min-w-0 flex-1">
                <span className="block font-medium">{i.productos.nombre}</span>
                <span className="block text-xs text-muted-foreground">{i.cantidad} u. · {cajas(i.cantidad, i.productos.unidades_por_caja)}{i.bonificadas ? ` · ${i.bonificadas} sin cargo` : ''} · {pesos(i.precio_unitario)} c/u{Number(i.descuento_pct) ? ` (−${i.descuento_pct}%)` : ''}</span>
                {i.campanas?.nombre && <span className="block text-xs text-muted-foreground">{i.campanas.nombre}</span>}
                {editable && (
                  <form action={quitarItemPedido} className="mt-1">
                    <input type="hidden" name="id" value={id} /><input type="hidden" name="item_id" value={i.id} />
                    <button className="min-h-[44px] text-xs text-muted-foreground hover:text-destructive">Quitar</button>
                  </form>
                )}
              </span>
              <span className="font-medium tabular-nums">{pesos(i.subtotal)}</span>
            </li>
          ))}
          <li className="flex items-center justify-between px-5 py-3 text-sm font-semibold"><span>Total · {p.unidades} u.</span><span className="text-base tabular-nums">{pesos(p.total)}</span></li>
        </ul>
        {(!!cargos?.length || (interno && p.modalidad === 'firme' && p.estado !== 'anulado' && !factura)) && (
          <div className="mt-4 border-t border-border pt-3">
            <h3 className="text-sm font-semibold">Otros conceptos de la factura</h3>
            {!!cargos?.length && (
              <ul className="mt-2 space-y-1 text-sm">
                {cargos.map((c) => (
                  <li key={c.id} className="flex flex-wrap items-center justify-between gap-2">
                    <span>{c.concepto} <span className="text-xs text-muted-foreground">({et(c.tipo)}{c.automatico ? ', automático' : ''})</span></span>
                    <span className="flex items-center gap-3">
                      <span className="tabular-nums">{pesos(c.importe)}</span>
                      {interno && !factura && (
                        <form action={quitarCargoPedido} className="print:hidden">
                          <input type="hidden" name="id" value={id} /><input type="hidden" name="cargo_id" value={c.id} />
                          <button className="text-xs text-muted-foreground hover:text-destructive">Quitar</button>
                        </form>
                      )}
                    </span>
                  </li>
                ))}
                <li className="flex justify-between border-t border-border pt-1 font-semibold"><span>Total a facturar</span><span className="tabular-nums">{pesos(totalFactura)}</span></li>
              </ul>
            )}
            {interno && p.modalidad === 'firme' && p.estado !== 'anulado' && !factura && (
              <form action={agregarCargoPedido} className={`mt-3 ${formGrilla} print:hidden`}>
                <input type="hidden" name="id" value={id} />
                <Campo etiqueta="Tipo">
                  <select name="tipo" className={caja} defaultValue="flete">
                    <option value="flete">Flete</option><option value="embalaje">Embalaje</option><option value="urgente">Entrega urgente</option><option value="otro">Otro</option>
                  </select>
                </Campo>
                <Campo etiqueta="Concepto (sale en la factura)"><input name="concepto" required className={caja} placeholder="Embalaje de regalo, envío en el día…" /></Campo>
                <Campo etiqueta="Importe"><input name="importe" type="number" min={0.01} step="0.01" required className={caja} /></Campo>
                <EnviarSvi>Agregar</EnviarSvi>
              </form>
            )}
          </div>
        )}
        {p.observaciones && <p className="mt-3 text-sm text-muted-foreground">Obs.: {p.observaciones}</p>}
        {(p.estado === 'entregado' || factura) && (
          <p className="mt-3 text-sm text-muted-foreground">
            {p.estado === 'entregado' && `Entregado el ${fecha(p.fecha_entrega)}`}
            {p.estado === 'entregado' && factura && ' · '}
            {factura && `Factura ${factura.comprobante} del ${fecha(factura.fecha)} por ${pesos(factura.importe)} · Vence ${fecha(factura.vencimiento)}`}
          </p>
        )}
        {p.modalidad === 'firme' && p.estado === 'entregado' && !factura && (
          <p className="mt-3 text-sm text-warning-foreground">Entregado y todavía sin facturar: no genera deuda hasta que se facture.</p>
        )}
      </Panel>

      {!!lotesBotella.length && (
        <Panel titulo="Lotes de botella entregados" className="mt-6">
          <div className="-mx-5 hidden overflow-x-auto md:block"><table className="tabla w-full text-sm">
            <thead><tr><th>Producto</th><th>Lote</th><th>Embotellado</th><th className="text-right">Botellas</th></tr></thead>
            <tbody>
              {lotesBotella.map((l, i) => (
                <tr key={i}>
                  <td>{l.producto}</td>
                  <td className="font-medium">{l.lote_etiqueta ?? l.lote_botella ?? <span className="text-muted-foreground">Sin lote registrado</span>}</td>
                  <td>{l.fecha_embotellado ? fecha(l.fecha_embotellado) : '—'}</td>
                  <td className="text-right tabular-nums">{nf(Number(l.botellas))}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
          <ul className="-mx-5 divide-y divide-border border-y border-border md:hidden">
            {lotesBotella.map((l, i) => (
              <li key={i} className="flex items-center gap-3 px-5 py-2.5 text-sm">
                <span className="min-w-0 flex-1"><span className="block font-medium">{l.lote_etiqueta ?? l.lote_botella ?? <span className="font-normal text-muted-foreground">Sin lote registrado</span>}</span>
                  <span className="block text-xs text-muted-foreground">{l.producto}{l.fecha_embotellado ? ` · embotellado ${fecha(l.fecha_embotellado)}` : ''}</span></span>
                <span className="tabular-nums">{nf(Number(l.botellas))}</span>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      {vc?.pedido_cliente_id && interno && (
        <p className="mt-4 rounded-lg border border-border bg-card px-4 py-2 text-sm">
          Venta directa del <Link className="link" href={`/pedidos-clientes/${vc.pedido_cliente_id}`}>pedido de cliente #{vc.pedidos_cliente?.numero}</Link>
          {vc.pedidos_cliente?.clientes?.razon_social ? ` de ${vc.pedidos_cliente.clientes.razon_social}` : ''}: el cliente sigue este pedido desde su portal.
        </p>
      )}

      {(!!envios.length || (interno && abierto)) && (
        <Panel titulo="Envío" className="mt-6">
          {envios.length ? (
            <ul className="space-y-3 text-sm">
              {envios.map((e) => (
                <li key={e.id ?? e.envio_id} className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    Envío #{e.numero} · <b>{e.transportista}</b> · {fecha(e.fecha)} · <Insignia tono={tonoEstado(e.estado)}>{et(e.estado)}</Insignia>
                    {e.remito && <> · Remito {e.remito}</>}{e.seguimiento && <> · Seguimiento {e.seguimiento}</>}
                    {interno && e.costo_estimado != null && <> · Flete estimado {pesos(Number(e.costo_estimado))}</>}
                    {interno && e.factura && <> · Factura {e.factura}</>}
                  </span>
                  {interno && ['programado', 'en_viaje'].includes(e.estado) && (
                    <form action={avanzarEnvio} className="flex gap-2 print:hidden">
                      <input type="hidden" name="envio_id" value={e.id} /><input type="hidden" name="volver" value={`/pedidos/${id}`} />
                      {e.estado === 'programado' && <BotonValor name="estado" value="en_viaje" className={BOTON.borde}>En viaje</BotonValor>}
                      <BotonValor name="estado" value="entregado" className={BOTON.borde}>Entregado</BotonValor>
                      {!e.factura && <BotonValor name="estado" value="anulado" className={BOTON.borde}>Anular</BotonValor>}
                    </form>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">Sin transportista asignado.</p>
          )}
          {interno && abierto && (
            transportistas?.length ? (
              <form action={guardarEnvio} className={`mt-4 ${formGrilla} print:hidden`}>
                <input type="hidden" name="pedido_id" value={id} />
                <Campo etiqueta="Transportista">
                  <select name="transportista_id" required className={caja}>
                    {transportistas.map((t) => <option key={t.id} value={t.id}>{t.razon_social}</option>)}
                  </select>
                </Campo>
                {!!depositos?.length && (
                  <Campo etiqueta="Sale del depósito">
                    <select name="deposito_id" className={caja} defaultValue={p.deposito_id ?? ''}>
                      <option value="">El del pedido</option>
                      {depositos.map((d) => <option key={d.id} value={d.id}>{d.nombre}</option>)}
                    </select>
                  </Campo>
                )}
                <Campo etiqueta="Fecha"><input type="date" name="fecha" defaultValue={hoy()} className={caja} /></Campo>
                <Campo etiqueta="Flete estimado" ayuda="Queda a pagar hasta que llegue su factura."><input name="costo_estimado" type="number" min={0} step="0.01" className={caja} /></Campo>
                <Campo etiqueta="Remito"><input name="remito" className={caja} /></Campo>
                <Campo etiqueta="N° de seguimiento"><input name="seguimiento" className={caja} /></Campo>
                <EnviarSvi>Asignar transportista</EnviarSvi>
              </form>
            ) : (
              <p className="mt-3 text-xs text-muted-foreground">Para asignar un envío, marcá un proveedor como transportista en <Link className="link" href="/envios">Envíos</Link>.</p>
            )
          )}
        </Panel>
      )}

      {(p.deposito_id || p.sin_stock || p.origen_numero || p.sin_stock_id) && (
        <Panel titulo={p.sin_stock ? 'Pedido sin stock' : 'Entrega'} className="mt-6">
          <div className="space-y-1 text-sm">
            {depNombre && <p>Depósito: <b>{depNombre}</b></p>}
            {!p.sin_stock && <p>{p.entrega === 'retira' ? <>Lo retira el distribuidor{p.fecha_retiro && <> · fecha probable <b>{fecha(p.fecha_retiro)}</b></>}</> : 'Envío de la bodega'}</p>}
            {p.sin_stock_id && <p>La parte que no había en stock está en el pedido <Link className="link" href={`/pedidos/${p.sin_stock_id}`}>#{p.sin_stock_numero}</Link>.</p>}
            {p.sin_stock && (
              <>
                {p.origen_numero && <p>Se separó del pedido <Link className="link" href={`/pedidos/${p.pedido_origen_id}`}>#{p.origen_numero}</Link> (lo que sí había en stock).</p>}
                <p>Lo necesita para el <b>{fecha(p.fecha_necesidad)}</b> · Respuesta: <Insignia tono={tonoEstado(p.estado_stock)}>{et(p.estado_stock)}</Insignia></p>
                {p.fecha_propuesta && <p>Fecha propuesta por la bodega: <b>{fecha(p.fecha_propuesta)}</b></p>}
                {p.fecha_comprometida && <p>Fecha comprometida: <b>{fecha(p.fecha_comprometida)}</b>{p.entrega === 'retira' && ' (lo retira el distribuidor)'}</p>}
                {p.respuesta_nota && <p className="text-muted-foreground">Bodega: {p.respuesta_nota}</p>}
                {p.respuesta_cliente && <p className="text-muted-foreground">Distribuidor: {p.respuesta_cliente}</p>}
                {p.estado_stock === 'aceptado' && abierto && <p className="text-xs text-muted-foreground">Reserva el stock del depósito a medida que ingresa, antes que los pedidos nuevos.</p>}
              </>
            )}
          </div>
          {p.sin_stock && abierto && interno && ['pendiente', 'propuesta'].includes(p.estado_stock) && (
            <form action={responderSinStock} className={`mt-4 ${formGrilla} print:hidden`}>
              <input type="hidden" name="id" value={id} />
              <Campo etiqueta="Otra fecha (para proponer)"><input type="date" name="fecha" min={hoy()} className={caja} /></Campo>
              <Campo etiqueta="Nota (obligatoria para rechazar)"><input name="nota" className={caja} placeholder="Entra con la próxima producción…" /></Campo>
              <BotonValor name="respuesta" value="acepta" className={BOTON.primario}>Acepto para el {fecha(p.fecha_necesidad)}</BotonValor>
              <BotonValor name="respuesta" value="propone" className={BOTON.borde}>Proponer la otra fecha</BotonValor>
              <BotonValor name="respuesta" value="rechaza" className="btn-peligro">Rechazar</BotonValor>
            </form>
          )}
          {p.sin_stock && abierto && ['pendiente', 'propuesta'].includes(p.estado_stock) && (!interno || p.estado_stock === 'propuesta') && (
            <form action={responderPropuesta} className={`mt-4 ${formGrilla} print:hidden`}>
              <input type="hidden" name="id" value={id} />
              <Campo etiqueta={interno ? 'Respuesta del distribuidor (si te avisó por otro medio)' : 'Comentario (opcional)'}><input name="nota" className={caja} /></Campo>
              {p.estado_stock === 'propuesta' && <BotonValor name="acepta" value="si" className={BOTON.primario}>Acepto el {fecha(p.fecha_propuesta)}</BotonValor>}
              <BotonValor name="acepta" value="no" className="btn-peligro">Desistir del pedido</BotonValor>
            </form>
          )}
        </Panel>
      )}

      {(entregable || facturable || (interno && abierto && !factura)) && (
        <div className="mt-6 grid gap-6 lg:grid-cols-2 print:hidden">
          {facturable && (
            <Panel titulo="Facturar">
              <p className="mb-3 text-sm text-muted-foreground">
                Genera la factura en la cuenta corriente del distribuidor: recién ahí nace la deuda. Se puede facturar antes o después de entregar. Una vez facturado, el pedido no cambia sus ítems ni se anula (se corrige con nota de crédito).
              </p>
              <form action={facturarPedido} className={`${formGrilla}`}>
                <input type="hidden" name="id" value={id} />
                <Campo etiqueta="N° de factura *"><input name="numero" required className={caja} placeholder="A-0001-00001234" /></Campo>
                <Campo etiqueta="Fecha"><input type="date" name="fecha" defaultValue={hoy()} className={caja} /></Campo>
                <Campo etiqueta="Vencimiento" ayuda="Vacío: fecha + plazo de pago del distribuidor."><input type="date" name="vencimiento" className={caja} /></Campo>
                <Enviar confirmar={`¿Facturar el pedido #${p.numero} por ${pesos(totalFactura)}?`}>Facturar</Enviar>
              </form>
            </Panel>
          )}
          {entregable && (
          <Panel titulo="Entregar">
            <p className="mb-3 text-sm text-muted-foreground">
              {p.modalidad === 'firme'
                ? factura
                  ? 'Suma la mercadería al stock del distribuidor. El pedido ya está facturado.'
                  : 'Suma la mercadería al stock del distribuidor. No genera deuda: queda a facturar, salvo que marques "Facturar ahora".'
                : 'Suma la mercadería al stock en consignación del distribuidor. No genera deuda: lo que venda a sus clientes queda a facturar.'}
            </p>
            <form action={entregarPedido} className={`${formGrilla}`}>
              <input type="hidden" name="id" value={id} />
              <Campo etiqueta="Fecha de entrega"><input type="date" name="fecha" defaultValue={hoy()} className={caja} /></Campo>
              {!!depositos?.length && (
                <Campo etiqueta="Sale del depósito">
                  <select name="deposito_id" className={caja} defaultValue={p.deposito_id ?? ''}>
                    <option value="">No descontar de un depósito</option>
                    {depositos.map((d) => <option key={d.id} value={d.id}>{d.nombre}</option>)}
                  </select>
                </Campo>
              )}
              {p.modalidad === 'firme' && !factura && (
                <>
                  <label className="flex min-h-[44px] items-center gap-2 text-sm"><input type="checkbox" name="facturar" className="h-4 w-4" /> Facturar ahora</label>
                  <Campo etiqueta="N° de factura"><input name="nro_factura" className={caja} placeholder="A-0001-00001234" /></Campo>
                </>
              )}
              <Enviar confirmar="¿Confirmás la entrega? No se puede deshacer (luego se corrige con una devolución).">Entregar pedido</Enviar>
            </form>
          </Panel>
          )}
          {interno && abierto && !factura && (
          <Panel titulo="Estado">
            <form action={cambiarEstadoPedido} className="flex flex-wrap gap-2">
              <input type="hidden" name="id" value={id} />
              {p.estado !== 'confirmado' && !esperaRespuesta && <BotonValor name="estado" value="confirmado" className={BOTON.borde}>Confirmar</BotonValor>}
              <BotonValor name="estado" value="anulado" className="btn-peligro">Anular pedido</BotonValor>
            </form>
          </Panel>
          )}
        </div>
      )}
      {!interno && p.estado === 'solicitado' && !p.sin_stock && (
        <p className="mt-4 text-sm text-muted-foreground">Recibimos tu pedido. Te avisamos cuando esté confirmado y despachado.</p>
      )}
    </div>
  );
}
