import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Plus, Send, PackageCheck, Receipt } from 'lucide-react';
import { fecha, hoy } from '@/lib/format';
import { Aviso } from '@/components/ui';
import { Encabezado, Vacio, BOTON } from '@/components/svi/pagina';
import { Insignia } from '@/components/svi/insignias';
import { CAMPO, Campo, ChipsEstado, Dato, Hoja, LineaDeTiempo, NumeroGrande, PieRegistrar } from '@/components/svi/hoja';
import { sesionCompras, cantidad, plata, plataCorta, InsigniaOC, ESTADOS_OC, textoOC, IVAS, FORMAS_PAGO, codigoSC } from '../comun';
import { accionOrden, anularFactura, anularOrden, anularRecepcion, cerrarOrden, emitirOrden, facturarOrden, guardarOrden } from '../acciones';
import { PanelRecibir } from '../recibir';

type Sp = { ok?: string; error?: string; estado?: string; ver?: string; nuevo?: string; recibir?: string; facturar?: string; prov?: string };
type OC = { id: string; numero: number; codigo: string; estado: string; proveedor: string; proveedor_email: string | null; proveedor_id: string; deposito: string; deposito_id: string;
  fecha: string; fecha_entrega: string; forma_pago: string; dias_pago: number; condiciones: string | null; notas: string | null; lugar_entrega: string | null;
  neto: number; iva: number; total: number; recibido_pct: number | null; recibido_neto: number; facturado: number; facturado_neto: number; a_facturar_neto: number;
  atrasada: boolean; email_envio: string | null; enviada_en: string | null; emitida_en: string | null; emitida_por_nombre: string | null; solicitud_numero: number | null; solicitud_id: string | null;
  created_at: string; motivo_anulacion: string | null };

export default async function Ordenes({ searchParams }: { searchParams: Promise<Sp> }) {
  const sp = await searchParams;
  const { supabase, interno, admin } = await sesionCompras();
  if (!interno) redirect('/compras/recepciones');
  const { data } = await supabase.from('v_ordenes_compra').select('*').order('numero', { ascending: false }).limit(500);
  const todas = (data ?? []) as OC[];
  const activo = sp.estado === 'abiertas' || (sp.estado && ESTADOS_OC.includes(sp.estado)) ? sp.estado : 'todas';
  const abiertas = (o: OC) => ['emitida', 'enviada', 'parcial'].includes(o.estado);
  const filas = activo === 'todas' ? todas : activo === 'abiertas' ? todas.filter(abiertas) : todas.filter((o) => o.estado === activo);
  const url = (c: Partial<Sp>) => {
    const u = new URLSearchParams();
    const b = { estado: sp.estado, ver: sp.ver, nuevo: sp.nuevo, recibir: sp.recibir, facturar: sp.facturar, ...c };
    for (const [k, v] of Object.entries(b)) if (v) u.set(k, v);
    return `/compras/ordenes${u.size ? `?${u}` : ''}`;
  };
  const chips = [
    { id: 'todas', texto: 'Todas', n: todas.length },
    { id: 'abiertas', texto: 'Por recibir', n: todas.filter(abiertas).length },
    ...ESTADOS_OC.filter((e) => todas.some((o) => o.estado === e)).map((e) => ({ id: e, texto: textoOC(e), n: todas.filter((o) => o.estado === e).length })),
  ];
  const total = filas.filter((o) => o.estado !== 'anulada').reduce((s, o) => s + Number(o.total), 0);
  const sel = sp.ver ? todas.find((o) => o.id === sp.ver) ?? null : null;

  return (
    <div className="font-svi">
      <Encabezado sobre="Compras" titulo="Órdenes de compra" bajada={`${filas.length} órdenes · ${plata(total)}`}
        acciones={<Link href={url({ nuevo: '1', ver: undefined })} scroll={false} className={BOTON.primario}><Plus className="h-4 w-4" /> Nueva orden</Link>} />
      <Aviso sp={sp} />
      <ChipsEstado opciones={chips} activo={activo ?? 'todas'} href={(id) => url({ estado: id === 'todas' ? undefined : id, ver: undefined })} />
      <section className="card-soft overflow-hidden">
        {!filas.length ? <div className="p-5"><Vacio titulo="Sin órdenes" texto="Creá una orden desde una solicitud cotizada o con «Nueva orden»." /></div> : (
          <ul className="divide-y divide-border">
            {filas.map((o) => (
              <li key={o.id}>
                <Link href={url({ ver: o.id, nuevo: undefined, recibir: undefined, facturar: undefined })} scroll={false}
                  className={`grid grid-cols-[5.5rem_1fr_auto] items-center gap-x-4 gap-y-1 px-5 py-3.5 transition hover:bg-accent/50 md:grid-cols-[6rem_1.4fr_6rem_9rem_8rem_8rem] ${sp.ver === o.id ? 'bg-primary/5' : ''}`}>
                  <span className="text-sm font-semibold">{o.codigo}</span>
                  <span className="min-w-0"><span className="block truncate text-sm">{o.proveedor}</span><span className="block truncate text-xs text-muted-foreground">{o.deposito}{o.solicitud_numero ? ` · ${codigoSC(o.solicitud_numero)}` : ''}</span></span>
                  <span className="hidden text-sm text-muted-foreground md:block">{fecha(o.fecha)}</span>
                  <span className="hidden items-center gap-2 text-sm text-muted-foreground md:flex">{fecha(o.fecha_entrega)}{o.atrasada && <Insignia tono="peligro" punto>Atrasada</Insignia>}</span>
                  <span className="hidden md:block"><InsigniaOC estado={o.estado} /></span>
                  <span className="justify-self-end text-right"><span className="block text-sm font-semibold tabular-nums">{plata(o.total)}</span><span className="block md:hidden"><InsigniaOC estado={o.estado} /></span></span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
      {sp.nuevo && <NuevaOrden cerrar={url({ nuevo: undefined })} prov={sp.prov} />}
      {sel && !sp.recibir && !sp.facturar && <FichaOrden o={sel} url={url} admin={admin} />}
      {sel && sp.recibir && <PanelRecibir o={sel} cerrar={url({ recibir: undefined })} volver={url({ recibir: undefined })} />}
      {sel && sp.facturar && <PanelFacturar o={sel} cerrar={url({ facturar: undefined })} volver={url({ facturar: undefined })} />}
    </div>
  );
}

async function FichaOrden({ o, url, admin }: { o: OC; url: (c: Partial<Sp>) => string; admin: boolean }) {
  const { supabase } = await sesionCompras();
  const volver = url({});
  const [{ data: items }, { data: recs }, { data: facs }] = await Promise.all([
    supabase.from('v_orden_compra_items').select('*').eq('orden_id', o.id).order('descripcion'),
    supabase.from('recepciones_compra').select('id,numero,fecha,remito,anulada,created_at').eq('orden_id', o.id).order('numero', { ascending: false }),
    supabase.from('facturas_compra').select('id,numero,fecha,neto,iva,otros,total,diferencia_pct,diferencia_aceptada').eq('orden_id', o.id).order('fecha', { ascending: false }),
  ]);
  const recibible = ['emitida', 'enviada', 'parcial'].includes(o.estado);
  const facturable = Number(o.a_facturar_neto) > 0 && o.estado !== 'anulada';
  return (
    <Hoja cerrar={url({ ver: undefined })} sobre="Orden de compra" titulo={o.codigo} ancho="lg"
      insignias={<><InsigniaOC estado={o.estado} />{o.atrasada && <Insignia tono="peligro" punto>Entrega atrasada</Insignia>}</>}
      bajada={<>{o.proveedor} · entrega {fecha(o.fecha_entrega)} en {o.lugar_entrega ?? o.deposito}</>}
      pie={o.estado === 'borrador' ? (
        <form action={emitirOrden} className="flex w-full gap-2">
          <input type="hidden" name="id" value={o.id} /><input type="hidden" name="volver" value={volver} />
          <button type="submit" className="inline-flex h-11 flex-1 items-center justify-center rounded-lg bg-primary text-sm font-medium text-primary-foreground hover:bg-primary/90">Emitir orden</button>
        </form>
      ) : recibible ? (
        <>
          <Link href={url({ recibir: '1' })} scroll={false} className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-lg bg-primary text-sm font-medium text-primary-foreground hover:bg-primary/90"><PackageCheck className="h-4 w-4" /> Recibir</Link>
          {facturable && <Link href={url({ facturar: '1' })} scroll={false} className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-lg border border-border bg-card text-sm font-medium hover:bg-accent"><Receipt className="h-4 w-4" /> Cargar factura</Link>}
        </>
      ) : facturable ? (
        <Link href={url({ facturar: '1' })} scroll={false} className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-lg bg-primary text-sm font-medium text-primary-foreground hover:bg-primary/90"><Receipt className="h-4 w-4" /> Cargar factura</Link>
      ) : undefined}>
      <div className="grid grid-cols-3 gap-2">
        <NumeroGrande etiqueta="Total" valor={plataCorta(Number(o.total))} />
        <NumeroGrande etiqueta="Recibido" valor={`${o.recibido_pct ?? 0}`} unidad="%" />
        <NumeroGrande etiqueta="Facturado" valor={plataCorta(Number(o.facturado))} />
      </div>
      <dl className="grid grid-cols-2 gap-4 rounded-xl border border-border bg-card p-4">
        <Dato etiqueta="Forma de pago">{o.forma_pago} · {o.dias_pago} días</Dato>
        <Dato etiqueta="Fecha">{fecha(o.fecha)}</Dato>
        <Dato etiqueta="Emitida">{o.emitida_en ? `${fecha(o.emitida_en)} · ${o.emitida_por_nombre ?? ''}` : '—'}</Dato>
        <Dato etiqueta="Enviada">{o.enviada_en ? `${fecha(o.enviada_en)} · ${o.email_envio}` : '—'}</Dato>
        {o.solicitud_numero && <Dato etiqueta="Solicitud"><Link href={`/compras/solicitudes?ver=${o.solicitud_id}`} className="text-primary hover:underline">{codigoSC(o.solicitud_numero)}</Link></Dato>}
        {o.condiciones && <Dato etiqueta="Condiciones">{o.condiciones}</Dato>}
      </dl>
      <ul className="divide-y divide-border rounded-xl border border-border bg-card">
        {(items ?? []).map((it) => (
          <li key={it.id} className="flex items-center gap-3 px-3 py-2.5">
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium">{it.descripcion}</span>
              <span className="text-xs text-muted-foreground">{cantidad(it.cantidad)} {it.unidad} × {plata(it.precio_unitario)} · IVA {Number(it.alicuota_iva)} %{Number(it.recibido) > 0 && ` · recibido ${cantidad(it.recibido)}`}</span>
            </span>
            {Number(it.pendiente) > 0 && Number(it.recibido) > 0 && <Insignia tono="alerta">Faltan {cantidad(it.pendiente)}</Insignia>}
            <span className="text-sm font-medium tabular-nums">{plata(it.neto)}</span>
          </li>
        ))}
        <li className="flex items-end justify-between px-3 py-3">
          <span className="text-sm text-muted-foreground">Neto {plata(o.neto)} + IVA {plata(o.iva)}</span>
          <span className="font-display text-3xl font-semibold">{plata(o.total)}</span>
        </li>
      </ul>

      {['emitida', 'enviada', 'parcial'].includes(o.estado) && (
        <form action={accionOrden} className="flex gap-2">
          <input type="hidden" name="id" value={o.id} /><input type="hidden" name="volver" value={volver} /><input type="hidden" name="accion" value="enviar" />
          <input type="email" name="email" required defaultValue={o.email_envio ?? o.proveedor_email ?? ''} placeholder="Email del proveedor" className={CAMPO} aria-label="Email del proveedor" />
          <button className="inline-flex h-11 shrink-0 items-center gap-2 rounded-lg border border-border bg-card px-4 text-sm font-medium hover:bg-accent"><Send className="h-4 w-4" /> {o.enviada_en ? 'Reenviar' : 'Enviar por email'}</button>
        </form>
      )}

      {(recs ?? []).length + (facs ?? []).length > 0 && (
        <div>
          <h3 className="mb-3 text-sm font-semibold">Recepciones y facturas</h3>
          <LineaDeTiempo hitos={[
            ...(facs ?? []).map((f) => ({ id: f.id, titulo: <>Factura {f.numero} · {plata(f.total)}</>,
              detalle: f.diferencia_aceptada ? `Diferencia ${f.diferencia_pct} % aceptada: ${f.diferencia_aceptada}` : 'Coincide con lo recibido',
              pie: <>{fecha(f.fecha)} · pendiente de pago en la <Link href="/proveedores" className="text-primary hover:underline">cuenta del proveedor</Link>{admin && <form action={anularFactura} className="inline"><input type="hidden" name="id" value={f.id} /><input type="hidden" name="volver" value={volver} /> · <button className="hover:text-destructive">anular</button></form>}</> })),
            ...(recs ?? []).map((r) => ({ id: r.id, titulo: <span className={r.anulada ? 'line-through' : ''}>Recepción Nº {r.numero}{r.remito ? ` · remito ${r.remito}` : ''}</span>,
              pie: <>{fecha(r.fecha)}{r.anulada ? ' · anulada' : admin && <form action={anularRecepcion} className="inline"><input type="hidden" name="id" value={r.id} /><input type="hidden" name="volver" value={volver} /> · <button className="hover:text-destructive">anular</button></form>}</> })),
          ]} />
        </div>
      )}

      {!['anulada', 'cerrada'].includes(o.estado) && (
        <details className="rounded-xl border border-border p-3 text-sm">
          <summary className="cursor-pointer text-muted-foreground">Más acciones</summary>
          <form action={accionOrden} className="mt-2 space-y-2">
            <input type="hidden" name="id" value={o.id} /><input type="hidden" name="volver" value={volver} />
            <input name="motivo" required placeholder="Motivo" className={CAMPO} />
            <div className="flex gap-2">
              {o.estado === 'parcial' && <button type="submit" formAction={cerrarOrden} className="h-10 flex-1 rounded-lg border border-border hover:bg-accent">Cerrar (no llega el resto)</button>}
              {(admin || o.estado === 'borrador') && <button type="submit" formAction={anularOrden} className="h-10 flex-1 rounded-lg border border-destructive/30 text-destructive hover:bg-destructive/10">Anular orden</button>}
            </div>
          </form>
        </details>
      )}
      {o.motivo_anulacion && <p className="rounded-xl bg-muted px-4 py-3 text-sm">Anulada: {o.motivo_anulacion}</p>}
    </Hoja>
  );
}

async function NuevaOrden({ cerrar, prov }: { cerrar: string; prov?: string }) {
  const { supabase } = await sesionCompras();
  const [{ data: provs }, { data: deps }, { data: ins }, { data: cfg }] = await Promise.all([
    supabase.from('proveedores').select('id,razon_social,dias_pago').eq('activo', true).order('razon_social'),
    supabase.from('depositos').select('id,nombre').eq('activo', true).eq('tipo', 'propio').order('nombre'),
    supabase.from('insumos').select('id,nombre,unidad').eq('activo', true).order('nombre'),
    supabase.from('config_compras').select('deposito_recepcion_id').maybeSingle(),
  ]);
  const en7 = new Date(Date.parse(`${hoy()}T12:00:00Z`) + 7 * 864e5).toISOString().slice(0, 10);
  return (
    <Hoja cerrar={cerrar} sobre="Registrar" titulo="Orden de compra" bajada="Sin solicitud previa (compras directas). Queda en borrador hasta emitirla." ancho="lg"
      pie={<PieRegistrar cerrar={cerrar} form="form-oc" guardar="Guardar borrador" />}>
      <form id="form-oc" action={guardarOrden} className="space-y-4">
        <input type="hidden" name="volver" value={cerrar} />
        <Campo etiqueta="Proveedor"><select name="proveedor_id" required defaultValue={prov ?? ''} className={CAMPO}><option value="">Elegí una opción</option>{(provs ?? []).map((p) => <option key={p.id} value={p.id}>{p.razon_social}</option>)}</select></Campo>
        <div className="grid grid-cols-2 gap-3">
          <Campo etiqueta="Entrega a más tardar"><input type="date" name="fecha_entrega" required min={hoy()} defaultValue={en7} className={CAMPO} /></Campo>
          <Campo etiqueta="Depósito de entrega"><select name="deposito_id" required defaultValue={cfg?.deposito_recepcion_id ?? ''} className={CAMPO}><option value="">Elegí</option>{(deps ?? []).map((d) => <option key={d.id} value={d.id}>{d.nombre}</option>)}</select></Campo>
          <Campo etiqueta="Forma de pago"><input name="forma_pago" required list="fp" defaultValue="Transferencia" className={CAMPO} /><datalist id="fp">{FORMAS_PAGO.map((x) => <option key={x} value={x} />)}</datalist></Campo>
          <Campo etiqueta="Plazo de pago" unidad="días"><input name="dias_pago" inputMode="numeric" placeholder="el del proveedor" className={`${CAMPO} pr-14`} /></Campo>
        </div>
        <fieldset className="space-y-2">
          <legend className="mb-1 text-xs font-medium text-muted-foreground">Renglones (precio unitario sin IVA)</legend>
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="grid grid-cols-[1fr_5rem_6.5rem_4.8rem] gap-2">
              <select name={`item_${i}_insumo_id`} className={CAMPO} defaultValue="" aria-label="Insumo"><option value="">{i === 0 ? 'Insumo' : 'Insumo (opcional)'}</option>{(ins ?? []).map((x) => <option key={x.id} value={x.id}>{x.nombre} ({x.unidad})</option>)}</select>
              <input name={`item_${i}_cantidad`} inputMode="decimal" placeholder="Cant." className={CAMPO} aria-label="Cantidad" />
              <input name={`item_${i}_precio_unitario`} inputMode="decimal" placeholder="$ unit." className={CAMPO} aria-label="Precio unitario" />
              <select name={`item_${i}_alicuota_iva`} className={CAMPO} aria-label="IVA">{IVAS.map((v) => <option key={v} value={v}>{v} %</option>)}</select>
            </div>
          ))}
          <details className="rounded-lg border border-dashed border-border p-3 text-sm">
            <summary className="cursor-pointer text-muted-foreground">Un servicio o algo que no es un insumo</summary>
            <div className="mt-2 grid grid-cols-[1fr_5rem_6.5rem_4.8rem] gap-2">
              <input name="item_9_descripcion" placeholder="Descripción" className={CAMPO} />
              <input name="item_9_cantidad" inputMode="decimal" placeholder="Cant." className={CAMPO} />
              <input name="item_9_precio_unitario" inputMode="decimal" placeholder="$ unit." className={CAMPO} />
              <select name="item_9_alicuota_iva" className={CAMPO}>{IVAS.map((v) => <option key={v} value={v}>{v} %</option>)}</select>
            </div>
          </details>
        </fieldset>
        <Campo etiqueta="Lugar de entrega (si no es el depósito)"><input name="lugar_entrega" className={CAMPO} /></Campo>
        <Campo etiqueta="Condiciones"><textarea name="condiciones" rows={2} className={`${CAMPO} h-auto py-2`} placeholder="Ej.: flete a cargo del proveedor, entrega en horario de 8 a 16" /></Campo>
      </form>
    </Hoja>
  );
}

function PanelFacturar({ o, cerrar, volver }: { o: OC; cerrar: string; volver: string }) {
  const esperado = Number(o.a_facturar_neto);
  return (
    <Hoja cerrar={cerrar} sobre={`Facturar · ${o.codigo}`} titulo="Factura del proveedor"
      bajada="Control de tres vías: el neto se compara con lo recibido × precio de la orden. Queda pendiente de pago en la cuenta del proveedor."
      pie={<PieRegistrar cerrar={cerrar} form="form-fac" guardar="Registrar factura" />}>
      <form id="form-fac" action={facturarOrden} className="space-y-4">
        <input type="hidden" name="id" value={o.id} /><input type="hidden" name="volver" value={volver} />
        <div className="rounded-xl bg-muted px-4 py-3 text-sm">Recibido sin facturar: <b>{plata(esperado)}</b> neto · se espera aprox. {plata(esperado * (Number(o.total) / Math.max(Number(o.neto), 1)))} con IVA</div>
        <div className="grid grid-cols-2 gap-3">
          <Campo etiqueta="Número de factura"><input name="numero" required className={CAMPO} placeholder="A-0001-00001234" /></Campo>
          <Campo etiqueta="Fecha"><input type="date" name="fecha" defaultValue={hoy()} className={CAMPO} /></Campo>
          <Campo etiqueta="Neto gravado"><input name="neto" required inputMode="decimal" defaultValue={esperado ? String(esperado) : ''} className={CAMPO} /></Campo>
          <Campo etiqueta="IVA"><input name="iva" inputMode="decimal" defaultValue={esperado ? String(Math.round(esperado * (Number(o.iva) / Math.max(Number(o.neto), 1)) * 100) / 100) : ''} className={CAMPO} /></Campo>
          <Campo etiqueta="Percepciones / otros"><input name="otros" inputMode="decimal" className={CAMPO} /></Campo>
          <Campo etiqueta="Vencimiento" ayuda={`Si no, a ${o.dias_pago} días`}><input type="date" name="vencimiento" className={CAMPO} /></Campo>
        </div>
        <Campo etiqueta="Si no coincide con lo recibido: motivo para aceptarla" ayuda="Solo hace falta si la diferencia supera la tolerancia."><input name="aceptar_diferencia" className={CAMPO} /></Campo>
      </form>
    </Hoja>
  );
}
