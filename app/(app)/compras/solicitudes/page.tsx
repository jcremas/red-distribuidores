import Link from 'next/link';
import { traerTodo } from '@/lib/traer-todo';
import { Paginador } from '@/components/svi/lista';
import { POR_PAGINA, numeroPagina, rangoPagina } from '@/lib/paginacion';
import { Plus } from 'lucide-react';
import { fecha, hoy } from '@/lib/format';
import { Aviso } from '@/components/ui';
import { Encabezado, Vacio, BOTON } from '@/components/svi/pagina';
import { Insignia } from '@/components/svi/insignias';
import { CAMPO, Campo, ChipsEstado, Dato, Hoja, LineaDeTiempo, NumeroGrande, PieRegistrar } from '@/components/svi/hoja';
import { sesionCompras, codigoSC, cantidad, plata, InsigniaSolicitud, ESTADOS_SOLICITUD, textoSolicitud, IVAS, FORMAS_PAGO } from '../comun';
import { borrarCotizacion, cancelarSolicitud, crearSolicitud, guardarCotizacion, ordenDesdeCotizacion, aprobarSolicitud, rechazarSolicitud } from '../acciones';

type Sp = { pagina?: string; ok?: string; error?: string; estado?: string; ver?: string; nuevo?: string; cotizar?: string; ot?: string; emb?: string };
type Sol = { id: string; numero: number; estado: string; ambito: string; urgente: boolean; fecha_necesidad: string; motivo: string | null; detalle: string | null;
  renglones: number; solicitado_por: string | null; solicitado_por_nombre: string | null; resuelto_por_nombre: string | null; resuelto_en: string | null;
  respuesta: string | null; created_at: string; atrasada: boolean; orden_trabajo_id: string | null; orden_trabajo_numero: number | null; embotellado_codigo: string | null };

export default async function Solicitudes({ searchParams }: { searchParams: Promise<Sp> }) {
  const sp = await searchParams;
  const { supabase, interno, enologo, admin, user } = await sesionCompras();
  // De a 50: el estado se filtra en la base y los chips cuentan en la base.
  const activo = sp.estado && ESTADOS_SOLICITUD.includes(sp.estado) ? sp.estado : 'todas';
  const pagina = numeroPagina(sp.pagina);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const enEstado = (q: any, e: string) => (e === 'todas' ? q : q.eq('estado', e));
  const ids = ['todas', ...ESTADOS_SOLICITUD];
  const [{ data, count }, ...conteos] = await Promise.all([
    enEstado(supabase.from('v_solicitudes_compra').select('*', { count: 'exact' }), activo).order('numero', { ascending: false }).order('id').range(...rangoPagina(pagina)),
    ...ids.map((e) => enEstado(supabase.from('v_solicitudes_compra').select('id', { count: 'exact', head: true }), e)),
  ]);
  const n = (e: string) => (conteos[ids.indexOf(e)]?.count ?? 0) as number;
  const filas = (data ?? []) as Sol[];
  const url = (c: Partial<Sp>) => {
    const u = new URLSearchParams();
    const b = { estado: sp.estado, pagina: sp.pagina, ver: sp.ver, nuevo: sp.nuevo, cotizar: sp.cotizar, ...c };
    for (const [k, v] of Object.entries(b)) if (v) u.set(k, v);
    return `/compras/solicitudes${u.size ? `?${u}` : ''}`;
  };
  const chips = [{ id: 'todas', texto: 'Todas', n: n('todas') }, ...ESTADOS_SOLICITUD.filter((e) => n(e) > 0).map((e) => ({ id: e, texto: textoSolicitud(e), n: n(e) }))];
  const porAprobar = n('pendiente');
  // la ficha puede ser de una solicitud que no está en esta página
  const sel = sp.ver ? filas.find((s) => s.id === sp.ver) ?? ((await supabase.from('v_solicitudes_compra').select('*').eq('id', sp.ver).maybeSingle()).data as Sol | null) : null;

  return (
    <div className="font-svi">
      <Encabezado sobre={interno ? 'Administración · Compras' : 'Gestión'} titulo="Solicitudes de compra"
        bajada={<>{n('todas')} solicitudes{porAprobar ? <> · <b className="text-foreground">{porAprobar} por aprobar</b></> : ''}</>}
        acciones={<Link href={url({ nuevo: '1', ver: undefined })} scroll={false} className={BOTON.primario}><Plus className="h-4 w-4" /> Nueva solicitud</Link>} />
      <Aviso sp={sp} />
      <ChipsEstado opciones={chips} activo={activo} href={(id) => url({ estado: id === 'todas' ? undefined : id, ver: undefined, pagina: undefined })} />
      <section className="card-soft overflow-hidden">
        {!filas.length ? <div className="p-5"><Vacio titulo="Sin solicitudes" texto="Pedí insumos desde acá, desde una orden de trabajo o desde Necesidades." /></div> : (
          <ul className="divide-y divide-border">
            {filas.map((s) => (
              <li key={s.id}>
                <Link href={url({ ver: s.id, nuevo: undefined, cotizar: undefined })} scroll={false}
                  className={`grid grid-cols-[5.5rem_1fr_auto] items-center gap-x-4 gap-y-1 px-5 py-3.5 transition hover:bg-accent/50 sm:grid-cols-[6rem_1fr_9rem_8rem_auto] ${sp.ver === s.id ? 'bg-primary/5' : ''}`}>
                  <span className="text-sm font-semibold">{codigoSC(s.numero)}</span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm text-foreground">{s.detalle}</span>
                    <span className="block truncate text-xs text-muted-foreground">{s.solicitado_por_nombre ?? '—'}{s.orden_trabajo_numero ? ` · OT Nº ${s.orden_trabajo_numero}` : ''}{s.embotellado_codigo ? ` · ${s.embotellado_codigo}` : ''}{s.ambito === 'red' ? ' · Red' : ''}</span>
                  </span>
                  <span className="hidden items-center gap-2 text-sm text-muted-foreground sm:flex">{fecha(s.fecha_necesidad)}{s.atrasada && <Insignia tono="peligro" punto>Riesgo</Insignia>}</span>
                  <span className="hidden sm:block">{s.urgente && <Insignia tono="peligro">Urgente</Insignia>}</span>
                  <span className="justify-self-end"><InsigniaSolicitud estado={s.estado} /></span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
      <Paginador total={(count ?? 0) as number} pagina={pagina} porPagina={POR_PAGINA} href={(k) => url({ pagina: k > 1 ? String(k) : undefined, ver: undefined, nuevo: undefined, cotizar: undefined })} />

      {sp.nuevo && <NuevaSolicitud sp={sp} cerrar={url({ nuevo: undefined })} interno={interno} />}
      {sel && <FichaSolicitud s={sel} sp={sp} url={url} interno={interno} admin={admin} enologo={enologo} uid={user.id} />}
    </div>
  );
}

async function NuevaSolicitud({ sp, cerrar, interno }: { sp: Sp; cerrar: string; interno: boolean }) {
  const { supabase } = await sesionCompras();
  const [{ data: ins }, { data: ots }] = await Promise.all([
    interno ? supabase.from('insumos').select('id,nombre,unidad').eq('activo', true).order('nombre') : supabase.rpc('insumos_bodega'),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    traerTodo<any>(() => supabase.from('v_ordenes_trabajo').select('id,numero,titulo').in('estado', ['pendiente', 'en_curso']).order('numero', { ascending: false }).order('id')).then((data) => ({ data })),
  ]);
  const insumos = (ins ?? []) as { id: string; nombre: string; unidad: string }[];
  const en7 = new Date(Date.parse(`${hoy()}T12:00:00Z`) + 7 * 864e5).toISOString().slice(0, 10);
  return (
    <Hoja cerrar={cerrar} sobre="Registrar" titulo="Solicitud de compra" bajada="Pedí insumos: la aprueba el enólogo (bodega) o un administrador y pasa a compras."
      pie={<PieRegistrar cerrar={cerrar} form="form-solicitud" guardar="Enviar a aprobar" />}>
      <form id="form-solicitud" action={crearSolicitud} className="space-y-4">
        <input type="hidden" name="volver" value={cerrar} />
        {interno && (
          <Campo etiqueta="Para">
            <select name="ambito" className={CAMPO} defaultValue="bodega"><option value="bodega">Bodega (enológicos, limpieza, laboratorio)</option><option value="red">Red y fraccionamiento (secos: vidrio, corchos, etiquetas, cajas)</option></select>
          </Campo>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Campo etiqueta="Se necesita para el"><input type="date" name="fecha_necesidad" required min={hoy()} defaultValue={en7} className={CAMPO} /></Campo>
          <label className="flex items-end gap-2 pb-3 text-sm"><input type="checkbox" name="urgente" className="h-4 w-4 accent-[oklch(var(--primary))]" /> Urgente</label>
        </div>
        <Campo etiqueta="Orden de trabajo (opcional)">
          <select name="orden_trabajo_id" defaultValue={sp.ot ?? ''} className={CAMPO}><option value="">Sin orden de trabajo</option>{(ots ?? []).map((o) => <option key={o.id} value={o.id}>Nº {o.numero} · {o.titulo}</option>)}</select>
        </Campo>
        {sp.emb && <input type="hidden" name="embotellado_id" value={sp.emb} />}
        <fieldset className="space-y-2">
          <legend className="mb-1 text-xs font-medium text-muted-foreground">Insumos</legend>
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="grid grid-cols-[1fr_6.5rem] gap-2">
              <select name={`item_${i}_insumo_id`} className={CAMPO} defaultValue="" required={i === 0}>
                <option value="">{i === 0 ? 'Elegí un insumo' : 'Otro insumo (opcional)'}</option>
                {insumos.map((x) => <option key={x.id} value={x.id}>{x.nombre} ({x.unidad})</option>)}
              </select>
              <input name={`item_${i}_cantidad`} inputMode="decimal" placeholder="Cant." className={CAMPO} required={i === 0} />
            </div>
          ))}
          <details className="rounded-lg border border-dashed border-border p-3 text-sm">
            <summary className="cursor-pointer text-muted-foreground">Algo que no está en la lista de insumos</summary>
            <div className="mt-2 grid grid-cols-[1fr_4.5rem_6rem] gap-2">
              <input name="item_9_nombre" placeholder="Descripción" className={CAMPO} />
              <input name="item_9_unidad" placeholder="u" className={CAMPO} />
              <input name="item_9_cantidad" inputMode="decimal" placeholder="Cant." className={CAMPO} />
            </div>
          </details>
        </fieldset>
        <Campo etiqueta="Motivo (opcional)"><textarea name="motivo" rows={2} className={`${CAMPO} h-auto py-2`} placeholder="Ej.: sulfitado post FML de los tintos" /></Campo>
      </form>
    </Hoja>
  );
}

async function FichaSolicitud({ s, sp, url, interno, admin, enologo, uid }: { s: Sol; sp: Sp; url: (c: Partial<Sp>) => string; interno: boolean; admin: boolean; enologo: boolean; uid: string }) {
  const { supabase } = await sesionCompras();
  const volver = url({});
  const [{ data: items }, cot, deps, provs] = await Promise.all([
    supabase.from('solicitud_compra_items').select('id,nombre,unidad,cantidad,nota').eq('solicitud_id', s.id).order('nombre'),
    interno ? supabase.from('v_cotizaciones_compra').select('*').eq('solicitud_id', s.id).order('total') : Promise.resolve({ data: [] }),
    interno ? supabase.from('depositos').select('id,nombre').eq('activo', true).eq('tipo', 'propio').order('nombre') : Promise.resolve({ data: [] }),
    interno && sp.cotizar ? supabase.from('proveedores').select('id,razon_social').eq('activo', true).order('razon_social') : Promise.resolve({ data: [] }),
  ]);
  const cots = (cot.data ?? []) as { id: string; proveedor: string; total: number; neto: number; plazo_entrega_dias: number | null; forma_pago: string | null; dias_pago: number | null; validez: string | null; vencida: boolean; elegida: boolean; renglones_cotizados: number; renglones_solicitud: number }[];
  const { data: precios } = cots.length ? await supabase.from('cotizacion_compra_items').select('cotizacion_id,item_id,precio_unitario').in('cotizacion_id', cots.map((c) => c.id)) : { data: [] };
  const puedeAprobar = s.estado === 'pendiente' && (admin || (enologo && s.ambito === 'bodega' && s.solicitado_por !== uid));
  const cotizable = interno && ['aprobada', 'en_compras'].includes(s.estado);
  const mejor = cots.filter((c) => c.renglones_cotizados === c.renglones_solicitud && !c.vencida).sort((a, b) => a.total - b.total)[0];
  const cancelable = !['ordenada', 'cancelada', 'rechazada'].includes(s.estado) && (interno || (s.solicitado_por === uid && s.estado === 'pendiente') || (enologo && s.ambito === 'bodega'));

  if (sp.cotizar && cotizable) {
    const cerrarCot = url({ cotizar: undefined });
    return (
      <Hoja cerrar={cerrarCot} sobre={`Cotizar · ${codigoSC(s.numero)}`} titulo="Presupuesto de proveedor" bajada="Cargá los precios que pasó el proveedor. Podés cargar varios y elegir el mejor." ancho="lg"
        pie={<PieRegistrar cerrar={cerrarCot} form="form-cot" />}>
        <form id="form-cot" action={guardarCotizacion} className="space-y-4">
          <input type="hidden" name="volver" value={volver} /><input type="hidden" name="solicitud_id" value={s.id} />
          <Campo etiqueta="Proveedor"><select name="proveedor_id" required className={CAMPO} defaultValue=""><option value="">Elegí una opción</option>{(provs.data ?? []).map((p: { id: string; razon_social: string }) => <option key={p.id} value={p.id}>{p.razon_social}</option>)}</select></Campo>
          <div className="grid grid-cols-2 gap-3">
            <Campo etiqueta="Nº de presupuesto"><input name="numero_proveedor" className={CAMPO} /></Campo>
            <Campo etiqueta="Válido hasta"><input type="date" name="validez" className={CAMPO} /></Campo>
            <Campo etiqueta="Entrega en" unidad="días"><input name="plazo_entrega_dias" inputMode="numeric" className={`${CAMPO} pr-14`} /></Campo>
            <Campo etiqueta="Forma de pago"><input name="forma_pago" list="formas-pago" className={CAMPO} /><datalist id="formas-pago">{FORMAS_PAGO.map((x) => <option key={x} value={x} />)}</datalist></Campo>
            <Campo etiqueta="Plazo de pago" unidad="días"><input name="dias_pago" inputMode="numeric" className={`${CAMPO} pr-14`} /></Campo>
          </div>
          <fieldset className="space-y-2">
            <legend className="mb-1 text-xs font-medium text-muted-foreground">Precio unitario sin IVA de cada renglón</legend>
            {(items ?? []).map((it, i) => (
              <div key={it.id} className="grid grid-cols-[1fr_6rem_7rem_5rem] items-center gap-2 text-sm">
                <input type="hidden" name={`item_${i}_item_id`} value={it.id} />
                <span className="min-w-0 truncate">{it.nombre}</span>
                <input name={`item_${i}_cantidad`} defaultValue={it.cantidad} inputMode="decimal" className={CAMPO} aria-label={`Cantidad de ${it.nombre}`} />
                <input name={`item_${i}_precio_unitario`} inputMode="decimal" placeholder="$ unit." className={CAMPO} aria-label={`Precio de ${it.nombre}`} />
                <select name={`item_${i}_alicuota_iva`} className={CAMPO} aria-label="IVA">{IVAS.map((v) => <option key={v} value={v}>{v} %</option>)}</select>
              </div>
            ))}
          </fieldset>
          <Campo etiqueta="Condiciones (opcional)"><textarea name="condiciones" rows={2} className={`${CAMPO} h-auto py-2`} /></Campo>
        </form>
      </Hoja>
    );
  }

  return (
    <Hoja cerrar={url({ ver: undefined })} sobre="Solicitud de compra" titulo={codigoSC(s.numero)}
      insignias={<><InsigniaSolicitud estado={s.estado} />{s.urgente && <Insignia tono="peligro">Urgente</Insignia>}{s.atrasada && <Insignia tono="peligro" punto>Fecha en riesgo</Insignia>}</>}
      bajada={<>Pidió {s.solicitado_por_nombre ?? '—'} el {fecha(s.created_at)} · para el {fecha(s.fecha_necesidad)}</>} ancho="lg">
      <dl className="grid grid-cols-2 gap-4 rounded-xl border border-border bg-card p-4">
        <Dato etiqueta="Para">{s.ambito === 'red' ? 'Red y fraccionamiento' : 'Bodega'}</Dato>
        <Dato etiqueta="Orden de trabajo">{s.orden_trabajo_numero ? <Link href="/bodega/ordenes" className="text-primary hover:underline">Nº {s.orden_trabajo_numero}</Link> : '—'}</Dato>
        <Dato etiqueta="Resolvió">{s.resuelto_por_nombre ?? '—'}</Dato>
        <Dato etiqueta="Embotellado">{s.embotellado_codigo ?? '—'}</Dato>
      </dl>
      {s.motivo && <p className="rounded-xl bg-muted px-4 py-3 text-sm"><span className="text-muted-foreground">Motivo: </span>{s.motivo}</p>}
      {s.respuesta && <p className={`rounded-xl px-4 py-3 text-sm ${s.estado === 'rechazada' || s.estado === 'cancelada' ? 'bg-destructive/10 text-destructive' : 'bg-muted'}`}>{s.estado === 'rechazada' ? 'Rechazada: ' : s.estado === 'cancelada' ? 'Cancelada: ' : 'Nota: '}{s.respuesta}</p>}

      <div>
        <h3 className="mb-2 text-sm font-semibold">Insumos pedidos</h3>
        <ul className="divide-y divide-border rounded-xl border border-border bg-card">
          {(items ?? []).map((it) => (
            <li key={it.id} className="flex items-center gap-3 px-3 py-2.5 text-sm">
              <span className="min-w-0 flex-1 truncate font-medium">{it.nombre}</span>
              {cots.map((c) => {
                const p = (precios ?? []).find((x) => x.cotizacion_id === c.id && x.item_id === it.id);
                return <span key={c.id} className="hidden w-24 text-right text-xs text-muted-foreground sm:block" title={c.proveedor}>{p ? plata(p.precio_unitario) : '—'}</span>;
              })}
              <span className="w-24 text-right tabular-nums">{cantidad(it.cantidad)} {it.unidad}</span>
            </li>
          ))}
        </ul>
      </div>

      {puedeAprobar && (
        <form action={aprobarSolicitud} className="space-y-2 rounded-xl border border-warning/35 bg-warning/10 p-4">
          <input type="hidden" name="id" value={s.id} /><input type="hidden" name="volver" value={volver} />
          <p className="text-sm font-medium">Esta solicitud espera tu aprobación</p>
          <textarea name="respuesta" rows={2} placeholder="Nota (obligatoria para rechazar)" className={`${CAMPO} h-auto py-2`} />
          <div className="flex gap-2">
            <button type="submit" formAction={aprobarSolicitud} className="inline-flex h-11 flex-1 items-center justify-center rounded-lg bg-primary text-sm font-medium text-primary-foreground hover:bg-primary/90">Aprobar</button>
            <button type="submit" formAction={rechazarSolicitud} className="inline-flex h-11 flex-1 items-center justify-center rounded-lg border border-border bg-card text-sm font-medium hover:bg-accent">Rechazar</button>
          </div>
        </form>
      )}

      {interno && ['aprobada', 'en_compras', 'ordenada'].includes(s.estado) && (
        <div>
          <div className="mb-2 flex items-center justify-between">
            <h3 className="text-sm font-semibold">Presupuestos</h3>
            <span className="flex flex-wrap gap-3">
              {cotizable && <Link href={url({ cotizar: '1' })} scroll={false} className="text-sm font-medium text-primary hover:underline">+ Cargar presupuesto</Link>}
              {cotizable && <Link href={`/compras/ordenes?nuevo=1&sol=${s.id}`} className="text-sm font-medium text-primary hover:underline">Crear orden de compra →</Link>}
            </span>
          </div>
          {!cots.length ? <p className="rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground">Pedí al menos dos presupuestos y cargalos acá para comparar.</p> : (
            <div className="grid gap-2 sm:grid-cols-2">
              {cots.map((c) => (
                <div key={c.id} className={`rounded-xl border p-4 ${c.elegida ? 'border-success/40 bg-success/5' : mejor?.id === c.id ? 'border-primary/40 bg-primary/5' : 'border-border bg-card'}`}>
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm font-semibold">{c.proveedor}</p>
                    {c.elegida ? <Insignia tono="ok">Elegida</Insignia> : mejor?.id === c.id ? <Insignia tono="vino">Mejor precio</Insignia> : c.vencida ? <Insignia tono="neutro">Vencida</Insignia> : null}
                  </div>
                  <p className="mt-1 font-display text-2xl font-semibold">{plata(c.total)}</p>
                  <p className="text-xs text-muted-foreground">{plata(c.neto)} + IVA · {c.renglones_cotizados}/{c.renglones_solicitud} renglones</p>
                  <p className="mt-1 text-xs text-muted-foreground">{c.plazo_entrega_dias != null ? `Entrega en ${c.plazo_entrega_dias} días` : 'Sin plazo'} · {c.forma_pago ?? 'sin forma de pago'}{c.dias_pago != null ? ` a ${c.dias_pago} días` : ''}</p>
                  {cotizable && (
                    <div className="mt-3 space-y-2">
                      <form action={ordenDesdeCotizacion} className="flex gap-2">
                        <input type="hidden" name="cotizacion_id" value={c.id} /><input type="hidden" name="volver" value={volver} />
                        <select name="deposito_id" className="h-9 min-w-0 flex-1 rounded-lg border border-border bg-card px-2 text-xs" aria-label="Depósito de entrega">{(deps.data ?? []).map((d: { id: string; nombre: string }) => <option key={d.id} value={d.id}>{d.nombre}</option>)}</select>
                        <button className="h-9 rounded-lg bg-primary px-3 text-xs font-medium text-primary-foreground hover:bg-primary/90">Crear OC</button>
                      </form>
                      <form action={borrarCotizacion}><input type="hidden" name="id" value={c.id} /><input type="hidden" name="volver" value={volver} /><button className="text-xs text-muted-foreground hover:text-destructive">Borrar</button></form>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
      {s.estado === 'ordenada' && interno && <Link href="/compras/ordenes" className="text-sm font-medium text-primary hover:underline">Ver la orden de compra →</Link>}

      {cancelable && (
        <details className="rounded-xl border border-border p-3 text-sm">
          <summary className="cursor-pointer text-muted-foreground">Cancelar la solicitud</summary>
          <form action={cancelarSolicitud} className="mt-2 flex gap-2">
            <input type="hidden" name="id" value={s.id} /><input type="hidden" name="volver" value={volver} />
            <input name="motivo" required placeholder="Motivo" className={CAMPO} />
            <button className="h-11 rounded-lg border border-destructive/30 px-4 text-destructive hover:bg-destructive/10">Cancelar</button>
          </form>
        </details>
      )}
      <LineaDeTiempo hitos={[
        ...(s.resuelto_en ? [{ id: 'r', titulo: s.estado === 'rechazada' ? 'Rechazada' : s.estado === 'cancelada' ? 'Cancelada' : 'Aprobada', pie: `${fecha(s.resuelto_en)} · ${s.resuelto_por_nombre ?? ''}` }] : []),
        { id: 'c', titulo: 'Pedida', detalle: s.detalle ?? undefined, pie: `${fecha(s.created_at)} · ${s.solicitado_por_nombre ?? ''}` },
      ]} />
    </Hoja>
  );
}
