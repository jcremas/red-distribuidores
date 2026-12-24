import Link from 'next/link';
import { notFound } from 'next/navigation';
import { sesion } from '@/lib/auth';
import { cajas, et, fecha, hoy, pesos } from '@/lib/format';
import { Aviso, Badge, Campo, Card, PageHeader, Tabla } from '@/components/ui';
import { Enviar, Imprimir } from '@/components/client';
import { cambiarEstadoPedido, entregarPedido, facturarPedido, quitarItemPedido, responderPropuesta, responderSinStock } from '../../acciones';
import { BotonValor } from '@/components/boton-valor';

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
    <>
      <PageHeader
        titulo={`Pedido #${p.numero}`}
        sub={<>{interno && <Link className="link" href={`/distribuidores/${p.distribuidor_id}`}>{p.distribuidor}</Link>} · {fecha(p.fecha)}</>}
        acciones={<>{p.sin_stock && <Badge tono="vino">Sin stock</Badge>}<Badge estado={p.modalidad}>{et(p.modalidad)}</Badge><Badge estado={p.estado}>{et(p.estado)}</Badge><Imprimir /></>}
      />
      <Aviso sp={sp} />
      <Card>
        <Tabla>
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
        </Tabla>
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
      </Card>

      {!!lotesBotella.length && (
        <Card titulo="Lotes de botella entregados" className="mt-6">
          <Tabla>
            <thead><tr><th>Producto</th><th>Lote</th><th>Embotellado</th><th className="text-right">Botellas</th></tr></thead>
            <tbody>
              {lotesBotella.map((l, i) => (
                <tr key={i}>
                  <td>{l.producto}</td>
                  <td className="font-medium">{l.lote_etiqueta ?? l.lote_botella ?? <span className="text-muted-foreground">Sin lote registrado</span>}</td>
                  <td>{l.fecha_embotellado ? fecha(l.fecha_embotellado) : '—'}</td>
                  <td className="text-right tabular-nums">{Number(l.botellas).toLocaleString('es-AR')}</td>
                </tr>
              ))}
            </tbody>
          </Tabla>
        </Card>
      )}

      {(p.deposito_id || p.sin_stock || p.origen_numero || p.sin_stock_id) && (
        <Card titulo={p.sin_stock ? 'Pedido sin stock' : 'Entrega'} className="mt-6">
          <div className="space-y-1 text-sm">
            {depNombre && <p>Depósito: <b>{depNombre}</b></p>}
            {!p.sin_stock && <p>{p.entrega === 'retira' ? <>Lo retira el distribuidor{p.fecha_retiro && <> · fecha probable <b>{fecha(p.fecha_retiro)}</b></>}</> : 'Envío de la bodega'}</p>}
            {p.sin_stock_id && <p>La parte que no había en stock está en el pedido <Link className="link" href={`/pedidos/${p.sin_stock_id}`}>#{p.sin_stock_numero}</Link>.</p>}
            {p.sin_stock && (
              <>
                {p.origen_numero && <p>Se separó del pedido <Link className="link" href={`/pedidos/${p.pedido_origen_id}`}>#{p.origen_numero}</Link> (lo que sí había en stock).</p>}
                <p>Lo necesita para el <b>{fecha(p.fecha_necesidad)}</b> · Respuesta: <Badge estado={p.estado_stock}>{et(p.estado_stock)}</Badge></p>
                {p.fecha_propuesta && <p>Fecha propuesta por la bodega: <b>{fecha(p.fecha_propuesta)}</b></p>}
                {p.fecha_comprometida && <p>Fecha comprometida: <b>{fecha(p.fecha_comprometida)}</b>{p.entrega === 'retira' && ' (lo retira el distribuidor)'}</p>}
                {p.respuesta_nota && <p className="text-muted-foreground">Bodega: {p.respuesta_nota}</p>}
                {p.respuesta_cliente && <p className="text-muted-foreground">Distribuidor: {p.respuesta_cliente}</p>}
                {p.estado_stock === 'aceptado' && abierto && <p className="text-xs text-muted-foreground">Reserva el stock del depósito a medida que ingresa, antes que los pedidos nuevos.</p>}
              </>
            )}
          </div>
          {p.sin_stock && abierto && interno && ['pendiente', 'propuesta'].includes(p.estado_stock) && (
            <form action={responderSinStock} className="mt-4 flex flex-wrap items-end gap-3 print:hidden">
              <input type="hidden" name="id" value={id} />
              <Campo label="Otra fecha (para proponer)"><input type="date" name="fecha" min={hoy()} className="input" /></Campo>
              <Campo label="Nota (obligatoria para rechazar)"><input name="nota" className="input w-72" placeholder="Entra con la próxima producción…" /></Campo>
              <BotonValor name="respuesta" value="acepta" className="btn">Acepto para el {fecha(p.fecha_necesidad)}</BotonValor>
              <BotonValor name="respuesta" value="propone" className="btn-sec">Proponer la otra fecha</BotonValor>
              <BotonValor name="respuesta" value="rechaza" className="btn-peligro">Rechazar</BotonValor>
            </form>
          )}
          {p.sin_stock && abierto && ['pendiente', 'propuesta'].includes(p.estado_stock) && (!interno || p.estado_stock === 'propuesta') && (
            <form action={responderPropuesta} className="mt-4 flex flex-wrap items-end gap-3 print:hidden">
              <input type="hidden" name="id" value={id} />
              <Campo label={interno ? 'Respuesta del distribuidor (si te avisó por otro medio)' : 'Comentario (opcional)'}><input name="nota" className="input w-72" /></Campo>
              {p.estado_stock === 'propuesta' && <BotonValor name="acepta" value="si" className="btn">Acepto el {fecha(p.fecha_propuesta)}</BotonValor>}
              <BotonValor name="acepta" value="no" className="btn-peligro">Desistir del pedido</BotonValor>
            </form>
          )}
        </Card>
      )}

      {(entregable || facturable || (interno && abierto && !factura)) && (
        <div className="mt-6 grid gap-6 lg:grid-cols-2 print:hidden">
          {facturable && (
            <Card titulo="Facturar">
              <p className="mb-3 text-sm text-muted-foreground">
                Genera la factura en la cuenta corriente del distribuidor: recién ahí nace la deuda. Se puede facturar antes o después de entregar. Una vez facturado, el pedido no cambia sus ítems ni se anula (se corrige con nota de crédito).
              </p>
              <form action={facturarPedido} className="flex flex-wrap items-end gap-3">
                <input type="hidden" name="id" value={id} />
                <Campo label="N° de factura *"><input name="numero" required className="input" placeholder="A-0001-00001234" /></Campo>
                <Campo label="Fecha"><input type="date" name="fecha" defaultValue={hoy()} className="input" /></Campo>
                <Campo label="Vencimiento" ayuda="Vacío: fecha + plazo de pago del distribuidor."><input type="date" name="vencimiento" className="input" /></Campo>
                <Enviar confirmar={`¿Facturar el pedido #${p.numero} por ${pesos(p.total)}?`}>Facturar</Enviar>
              </form>
            </Card>
          )}
          {entregable && (
          <Card titulo="Entregar">
            <p className="mb-3 text-sm text-muted-foreground">
              {p.modalidad === 'firme'
                ? factura
                  ? 'Suma la mercadería al stock del distribuidor. El pedido ya está facturado.'
                  : 'Suma la mercadería al stock del distribuidor. No genera deuda: queda a facturar, salvo que marques "Facturar ahora".'
                : 'Suma la mercadería al stock en consignación del distribuidor. No genera deuda: lo que venda a sus clientes queda a facturar.'}
            </p>
            <form action={entregarPedido} className="flex flex-wrap items-end gap-3">
              <input type="hidden" name="id" value={id} />
              <Campo label="Fecha de entrega"><input type="date" name="fecha" defaultValue={hoy()} className="input" /></Campo>
              {!!depositos?.length && (
                <Campo label="Sale del depósito">
                  <select name="deposito_id" className="input" defaultValue={p.deposito_id ?? ''}>
                    <option value="">No descontar de un depósito</option>
                    {depositos.map((d) => <option key={d.id} value={d.id}>{d.nombre}</option>)}
                  </select>
                </Campo>
              )}
              {p.modalidad === 'firme' && !factura && (
                <>
                  <label className="flex items-center gap-2 pb-2 text-sm"><input type="checkbox" name="facturar" /> Facturar ahora</label>
                  <Campo label="N° de factura"><input name="nro_factura" className="input" placeholder="A-0001-00001234" /></Campo>
                </>
              )}
              <Enviar confirmar="¿Confirmás la entrega? No se puede deshacer (luego se corrige con una devolución).">Entregar pedido</Enviar>
            </form>
          </Card>
          )}
          {interno && abierto && !factura && (
          <Card titulo="Estado">
            <form action={cambiarEstadoPedido} className="flex flex-wrap gap-2">
              <input type="hidden" name="id" value={id} />
              {p.estado !== 'confirmado' && !esperaRespuesta && <BotonValor name="estado" value="confirmado" className="btn-sec">Confirmar</BotonValor>}
              <BotonValor name="estado" value="anulado" className="btn-peligro">Anular pedido</BotonValor>
            </form>
          </Card>
          )}
        </div>
      )}
      {!interno && p.estado === 'solicitado' && !p.sin_stock && (
        <p className="mt-4 text-sm text-muted-foreground">Recibimos tu pedido. Te avisamos cuando esté confirmado y despachado.</p>
      )}
    </>
  );
}
