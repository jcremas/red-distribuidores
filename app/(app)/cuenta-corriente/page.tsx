import Link from 'next/link';
import { traerTodo } from '@/lib/traer-todo';
import { POR_PAGINA, numeroPagina, rangoPagina } from '@/lib/paginacion';
import { resumenAFacturar } from '@/lib/resumenes';
import { sesion } from '@/lib/auth';
import { cartera as carteraVendedor } from '@/lib/cartera';
import { MEDIOS, et, fecha, hoy, pesos } from '@/lib/format';
import { Aviso } from '@/components/ui';
import { ExportarCSV, Imprimir } from '@/components/client';
import { EnviarSvi } from '@/components/svi/enviar';
import { tonoEstado } from '@/components/svi/tonos';
import { ComprobantePago } from '@/components/comprobante-pago';
import { enlacesComprobantes } from '@/lib/comprobantes';
import { ajusteCuenta, registrarComprobante, registrarPago, revisarPago } from '../acciones';
import { BotonValor } from '@/components/boton-valor';
import { Banknote, Plus, Receipt, TriangleAlert, Wallet } from 'lucide-react';
import { Kpi } from '@/components/svi/kpi';
import { Insignia } from '@/components/svi/insignias';
import { Aparecer, BOTON, Encabezado, Panel, Vacio } from '@/components/svi/pagina';
import { Campo, Dato, Hoja, NumeroGrande } from '@/components/svi/hoja';

const caja = 'h-11 w-full rounded-lg border border-border bg-card px-3 text-sm text-foreground md:h-9';
import { BarraLista, Chip, FilaTarjeta, ListaAdaptable, Paginador, SelectorVista, armarUrl } from '@/components/svi/lista';

const masDias = (n: number) => {
  const d = new Date(hoy() + 'T12:00:00');
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
};

function FormPago({ distribuidores, d, interno, usuario }: { distribuidores: { id: string; razon_social: string }[]; d?: string; interno: boolean; usuario: string }) {
  return (
    <form action={registrarPago} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {interno ? (
        <Campo etiqueta="Distribuidor *">
          <select name="distribuidor_id" required defaultValue={d ?? ''} className={caja}>
            <option value="">Elegí…</option>
            {distribuidores.map((x) => <option key={x.id} value={x.id}>{x.razon_social}</option>)}
          </select>
        </Campo>
      ) : (
        <input type="hidden" name="distribuidor_id" value={d ?? ''} />
      )}
      <Campo etiqueta="Fecha del pago"><input type="date" name="fecha" defaultValue={hoy()} className={caja} /></Campo>
      <Campo etiqueta="Importe *"><input type="number" name="importe" step="0.01" min={0.01} required className={caja} /></Campo>
      <Campo etiqueta="Tipo de pago">
        <select name="medio" className={caja}>{MEDIOS.map((m) => <option key={m} value={m}>{et(m)}</option>)}</select>
      </Campo>
      <Campo etiqueta="Número" ayuda="N° de cheque, operación o comprobante. Obligatorio en cheques."><input name="numero" className={caja} /></Campo>
      <Campo etiqueta="Banco"><input name="banco" className={caja} /></Campo>
      <Campo etiqueta="Vencimiento" ayuda="Fecha de cobro del cheque / eCheq. Obligatoria en cheques."><input type="date" name="fecha_acreditacion" className={caja} /></Campo>
      <Campo etiqueta="Notas"><input name="notas" className={caja} /></Campo>
      <div className="sm:col-span-2 lg:col-span-4">
        <span className="mb-1 block text-xs font-medium text-muted-foreground">Comprobante (foto o captura de la transferencia, opcional)</span>
        <ComprobantePago usuario={usuario} />
      </div>
      <div><EnviarSvi>{interno ? 'Registrar pago' : 'Informar pago'}</EnviarSvi></div>
    </form>
  );
}

export default async function CuentaCorriente({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; d?: string; facturas?: string; v?: string; q?: string; f?: string; ver?: string; pago?: string; pd?: string; vista?: string; pagina?: string; pagos_pagina?: string }> }) {
  const sp = await searchParams;
  const { supabase, interno, user } = await sesion();
  const { data: ds } = await supabase.from('distribuidores').select('id,razon_social').order('razon_social');
  const d = interno ? sp.d : ds?.[0]?.id;

  // ----- Resumen de toda la red (interno sin filtro), estilo Administración -----
  if (interno && !d) {
    const c = await carteraVendedor(supabase, sp.v, user.id);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const deCartera = <Q,>(q: Q): Q => (c.ids ? (q as any).in('distribuidor_id', c.ids) : q);
    const [{ data: saldos }, { data: pendientes }, { data: cartera }, { data: vencimientos }] = await Promise.all([
      deCartera(supabase.from('v_saldos').select('*').order('saldo', { ascending: false })),
      deCartera(supabase.from('pagos').select('*, distribuidores(razon_social)').eq('estado', 'informado').order('fecha')),
      deCartera(supabase.from('pagos').select('*, distribuidores(razon_social)').in('medio', ['echeq', 'cheque']).eq('estado', 'confirmado').gte('fecha_acreditacion', hoy()).order('fecha_acreditacion')),
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      traerTodo<any>(() => deCartera(supabase.from('v_facturas').select('*').gt('pendiente', 0).lte('vencimiento', masDias(15)).order('vencimiento').order('id'))).then((data) => ({ data })),
    ]);
    const af = await resumenAFacturar(supabase, c.ids ?? null);
    const enlacePend = await enlacesComprobantes(supabase, (pendientes ?? []).map((p) => p.comprobante_archivo));
    const aFacturar = af.pedidos_importe + af.consignacion_importe;
    type Sal = { distribuidor_id: string; distribuidor: string; zona: string | null; saldo: number; vencido: number; limite_credito: number; credito_disponible: number; ultimo_pago: string | null; pagos_por_confirmar: number };
    const todos = (saldos ?? []) as Sal[];
    const tot = (k: keyof Sal) => todos.reduce((s, r) => s + Number(r[k] ?? 0), 0);
    const FIL: { id: string; texto: string; f: (r: Sal) => boolean }[] = [
      { id: 'todos', texto: 'Todos', f: () => true },
      { id: 'deuda', texto: 'Con saldo', f: (r) => Number(r.saldo) > 0 },
      { id: 'vencido', texto: 'Con vencido', f: (r) => Number(r.vencido) > 0 },
      { id: 'excedidos', texto: 'Sin crédito disponible', f: (r) => Number(r.limite_credito) > 0 && Number(r.credito_disponible) < 0 },
      { id: 'informados', texto: 'Pagos por confirmar', f: (r) => Number(r.pagos_por_confirmar) > 0 },
    ];
    const fil = FIL.find((x) => x.id === sp.f) ?? FIL[0];
    const texto = (sp.q ?? '').trim().toLowerCase();
    const filas = todos.filter((r) => !texto || r.distribuidor.toLowerCase().includes(texto)).filter(fil.f);
    const base = { v: sp.v, q: sp.q, f: sp.f, ver: sp.ver, vista: sp.vista };
    const enTarjetas = sp.vista === 'tarjetas';
    const url = armarUrl('/cuenta-corriente', base);
    const mia = c.vendedores.some((x) => x.id === c.yo);
    const elegido = sp.ver ? todos.find((r) => r.distribuidor_id === sp.ver) : null;
    const tonoFac = (e: string) => (e === 'vencida' ? 'peligro' : e === 'parcial' ? 'alerta' : 'neutro') as 'peligro' | 'alerta' | 'neutro';
    return (
      <div className="font-svi">
        <Encabezado sobre={interno ? 'Red · Cobranzas' : 'Cuenta'} titulo="Cuenta corriente" bajada="Cuánto te debe cada distribuidor, qué está vencido y qué pagos faltan confirmar"
          acciones={<>
            <ExportarCSV nombre="saldos" filas={todos.map((s) => ({ Distribuidor: s.distribuidor, Saldo: s.saldo, Vencido: s.vencido, 'Limite credito': s.limite_credito, 'Ultimo pago': s.ultimo_pago ?? '' }))} />
            <Link href={url({ pago: '1', ver: undefined })} scroll={false} className={BOTON.primario}><Plus className="h-4 w-4" aria-hidden /> Registrar pago</Link>
          </>} />
        <Aviso sp={sp} />
        <div className="mb-6 grid grid-cols-2 gap-3 xl:grid-cols-4">
          <Kpi orden={0} etiqueta="Total adeudado" icono={Wallet} valor={pesos(tot('saldo'))} detalle="Facturado y no cobrado" />
          <Kpi orden={1} etiqueta="Vencido" icono={TriangleAlert} valor={pesos(tot('vencido'))} tono={tot('vencido') > 0 ? 'peligro' : 'neutro'} href={url({ f: 'vencido' })} detalle={`${todos.filter((r) => Number(r.vencido) > 0).length} distribuidores`} />
          <Kpi orden={2} etiqueta="Cheques en cartera" icono={Banknote} valor={pesos((cartera ?? []).reduce((s, c) => s + Number(c.importe), 0))} detalle={`${cartera?.length ?? 0} a cobrar`} href="/cheques" />
          <Kpi orden={3} etiqueta="A facturar" icono={Receipt} valor={pesos(aFacturar)} detalle="Entregado y consignación vendida" tono={aFacturar > 0 ? 'alerta' : 'neutro'} href="/cuenta-corriente/a-facturar" />
        </div>

        {!!pendientes?.length && (
          <Aparecer><section className="mb-6 rounded-xl border border-l-4 border-border border-l-warning bg-card p-4 shadow-soft" aria-labelledby="pinf">
            <h2 id="pinf" className="text-sm font-semibold">Pagos informados por confirmar <span className="font-normal text-muted-foreground">· {pendientes.length} · {pesos(pendientes.reduce((s, p) => s + Number(p.importe), 0))}</span></h2>
            <ul className="mt-2 divide-y divide-border">
              {pendientes.map((p) => (
                <li key={p.id} className="flex flex-wrap items-center gap-3 py-2.5 text-sm">
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">{p.distribuidores?.razon_social} · {pesos(p.importe)}</span>
                    <span className="block text-xs text-muted-foreground">{fecha(p.fecha)} · {et(p.medio)} {p.numero} {p.banco && `· ${p.banco}`}
                      {p.comprobante_archivo && enlacePend.get(p.comprobante_archivo) && <> · <a href={enlacePend.get(p.comprobante_archivo)} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">Ver comprobante</a></>}</span>
                  </span>
                  <form action={revisarPago} className="flex gap-2">
                    <input type="hidden" name="id" value={p.id} />
                    <BotonValor name="estado" value="confirmado" className={BOTON.primario}>Confirmar</BotonValor>
                    <BotonValor name="estado" value="rechazado" className={BOTON.borde}>Rechazar</BotonValor>
                  </form>
                </li>
              ))}
            </ul>
          </section></Aparecer>
        )}

        <BarraLista ruta="/cuenta-corriente" params={base} q={sp.q} placeholder="Buscá un distribuidor…"
          total={`${filas.length} de ${todos.length}`}
          acciones={<SelectorVista lista={!enTarjetas} hrefTarjetas={url({ vista: 'tarjetas', ver: undefined })} hrefLista={url({ vista: undefined, ver: undefined })} />}
          chips={<>
            {FIL.map((x) => {
              const n = todos.filter(x.f).length;
              const activo = x.id === fil.id;
              if (!n && !activo && x.id !== 'todos') return null;
              return <Chip key={x.id} href={url({ f: activo || x.id === 'todos' ? undefined : x.id, ver: undefined })} activo={activo && x.id !== 'todos'}>{x.texto} <span className="ml-1 tabular-nums">{n}</span></Chip>;
            })}
            {c.vendedores.length > 0 && (mia
              ? <Chip href={url({ v: c.v === c.yo ? undefined : c.yo, ver: undefined })} activo={c.v === c.yo}>Mi cartera</Chip>
              : c.v ? <Chip href={url({ v: undefined })} activo>Cartera de {c.vendedores.find((x) => x.id === c.v)?.nombre}</Chip> : null)}
          </>} />
        {enTarjetas ? (!filas.length ? <section className="card-soft p-5"><Vacio titulo="Nadie con estos criterios" texto="Probá con otro filtro o tocá Limpiar." /></section> : (
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {filas.map((r) => (
              <li key={r.distribuidor_id}>
                <Link href={url({ ver: r.distribuidor_id })} scroll={false}
                  className={`card-soft flex h-full min-h-[132px] flex-col gap-3 p-4 transition hover:-translate-y-0.5 hover:shadow-lift ${sp.ver === r.distribuidor_id ? 'ring-2 ring-primary/40' : ''}`}>
                  <span className="flex items-start gap-2">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold text-foreground">{r.distribuidor}</span>
                      <span className="block truncate text-xs text-muted-foreground">Último pago {fecha(r.ultimo_pago)}{Number(r.pagos_por_confirmar) ? ` · ${pesos(r.pagos_por_confirmar)} por confirmar` : ''}</span>
                    </span>
                    {Number(r.limite_credito) > 0 && r.credito_disponible < 0 && <Insignia tono="peligro">Sin crédito</Insignia>}
                  </span>
                  <span className="mt-auto grid grid-cols-3 gap-2">
                    <span><span className="block text-[10px] uppercase tracking-[0.1em] text-muted-foreground">Saldo</span><span className="text-lg font-semibold tabular-nums">{pesos(r.saldo)}</span></span>
                    <span><span className="block text-[10px] uppercase tracking-[0.1em] text-muted-foreground">Vencido</span><span className={`text-lg font-semibold tabular-nums ${r.vencido > 0 ? 'text-destructive' : 'text-muted-foreground'}`}>{pesos(r.vencido)}</span></span>
                    <span className="text-right"><span className="block text-[10px] uppercase tracking-[0.1em] text-muted-foreground">Disponible</span><span className={`text-lg font-semibold tabular-nums ${r.credito_disponible < 0 ? 'text-destructive' : ''}`}>{Number(r.limite_credito) > 0 ? pesos(r.credito_disponible) : '—'}</span></span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )) : <ListaAdaptable
          vacio={!filas.length ? <Vacio titulo="Nadie con estos criterios" texto="Probá con otro filtro o tocá Limpiar." /> : undefined}
          tabla={
            <table className="w-full text-sm">
              <thead><tr className="border-b border-border text-left text-[11px] uppercase tracking-[0.1em] text-muted-foreground">
                <th className="px-4 py-3 font-medium">Distribuidor</th><th className="px-4 py-3 text-right font-medium">Saldo</th><th className="px-4 py-3 text-right font-medium">Vencido</th>
                <th className="px-4 py-3 text-right font-medium">A vencer</th><th className="px-4 py-3 text-right font-medium">Límite</th><th className="px-4 py-3 text-right font-medium">Disponible</th><th className="px-4 py-3 font-medium">Último pago</th>
              </tr></thead>
              <tbody className="divide-y divide-border">
                {filas.map((r) => (
                  <tr key={r.distribuidor_id} className={`transition hover:bg-accent/40 ${sp.ver === r.distribuidor_id ? 'bg-primary/5' : ''}`}>
                    <td className="px-4 py-2.5"><Link href={url({ ver: r.distribuidor_id })} scroll={false} className="font-semibold text-primary hover:underline">{r.distribuidor}</Link></td>
                    <td className="px-4 py-2.5 text-right font-medium tabular-nums">{pesos(r.saldo)}</td>
                    <td className={`px-4 py-2.5 text-right tabular-nums ${r.vencido > 0 ? 'font-medium text-destructive' : 'text-muted-foreground'}`}>{pesos(r.vencido)}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{pesos(Math.max(0, r.saldo - r.vencido))}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{pesos(r.limite_credito)}</td>
                    <td className={`px-4 py-2.5 text-right tabular-nums ${r.credito_disponible < 0 ? 'text-destructive' : ''}`}>{pesos(r.credito_disponible)}</td>
                    <td className="px-4 py-2.5 tabular-nums">{fecha(r.ultimo_pago)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          }
          tarjetas={filas.map((r) => (
            <li key={r.distribuidor_id}><FilaTarjeta href={url({ ver: r.distribuidor_id })} activa={sp.ver === r.distribuidor_id}
              titulo={r.distribuidor} detalle={`Último pago ${fecha(r.ultimo_pago)}`}
              estado={r.vencido > 0 ? <Insignia tono="peligro" punto>{pesos(r.vencido)} vencido</Insignia> : undefined}
              cifra={pesos(r.saldo)} subcifra="saldo" /></li>
          ))} />}

        <div className="mt-6 grid gap-4 lg:grid-cols-2">
          <Panel titulo="Vencimientos" bajada="Facturas vencidas y por vencer en 15 días">
            {!vencimientos?.length ? <Vacio titulo="Nada vencido ni por vencer" /> : (
              <ul className="-mx-2">{vencimientos.slice(0, 12).map((f) => (
                <li key={f.id}><Link href={url({ ver: f.distribuidor_id })} scroll={false} className="flex min-h-[44px] items-center gap-3 rounded-lg px-2 py-2 hover:bg-accent/60">
                  <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{f.distribuidor}</span><span className="block text-xs text-muted-foreground">{et(f.tipo)} {f.comprobante} · vence {fecha(f.vencimiento)}{f.dias_vencida ? ` · hace ${f.dias_vencida} días` : ''}</span></span>
                  <Insignia tono={tonoFac(f.estado)}>{et(f.estado)}</Insignia>
                  <span className="text-right text-sm font-medium tabular-nums">{pesos(f.pendiente)}</span>
                </Link></li>))}</ul>
            )}
          </Panel>
          <Panel titulo="Cheques y eCheqs en cartera" bajada="Por fecha de cobro">
            {!cartera?.length ? <Vacio titulo="Sin cheques a cobrar" /> : (
              <ul className="-mx-2">{cartera.slice(0, 12).map((ch) => (
                <li key={ch.id} className="flex min-h-[44px] items-center gap-3 px-2 py-2">
                  <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{ch.distribuidores?.razon_social}</span><span className="block text-xs text-muted-foreground">{ch.banco} {ch.numero} · cobro {fecha(ch.fecha_acreditacion)}</span></span>
                  <span className="text-right text-sm font-medium tabular-nums">{pesos(ch.importe)}</span>
                </li>))}</ul>
            )}
          </Panel>
        </div>

        {elegido && (
          <Hoja cerrar={url({ ver: undefined })} sobre="Cuenta corriente" titulo={elegido.distribuidor}
            insignias={elegido.vencido > 0 ? <Insignia tono="peligro" punto>Deuda vencida</Insignia> : undefined}
            pie={<><Link href={`/cuenta-corriente?d=${elegido.distribuidor_id}`} className={`${BOTON.primario} flex-1`}>Ver movimientos y facturas</Link><Link href={url({ ver: undefined, pago: '1', pd: elegido.distribuidor_id })} scroll={false} className={BOTON.borde}>Registrar pago</Link></>}>
            <div className="grid grid-cols-2 gap-4">
              <NumeroGrande etiqueta="Saldo" valor={pesos(elegido.saldo)} />
              <NumeroGrande etiqueta="Vencido" valor={pesos(elegido.vencido)} clase={elegido.vencido > 0 ? 'text-destructive' : ''} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Dato etiqueta="A vencer">{pesos(Math.max(0, elegido.saldo - elegido.vencido))}</Dato>
              <Dato etiqueta="Límite / disponible">{pesos(elegido.limite_credito)} · {pesos(elegido.credito_disponible)}</Dato>
              <Dato etiqueta="Último pago">{fecha(elegido.ultimo_pago)}</Dato>
              <Dato etiqueta="Pagos por confirmar">{Number(elegido.pagos_por_confirmar) ? pesos(elegido.pagos_por_confirmar) : '—'}</Dato>
            </div>
            <section>
              <h3 className="mb-2 text-sm font-semibold">Facturas pendientes próximas</h3>
              {(vencimientos ?? []).filter((f) => f.distribuidor_id === elegido.distribuidor_id).length ? (
                <ul className="divide-y divide-border rounded-xl border border-border">{(vencimientos ?? []).filter((f) => f.distribuidor_id === elegido.distribuidor_id).map((f) => (
                  <li key={f.id} className="flex items-center gap-3 px-3 py-2 text-sm"><span className="min-w-0 flex-1">{et(f.tipo)} {f.comprobante}<span className="block text-xs text-muted-foreground">vence {fecha(f.vencimiento)}</span></span><Insignia tono={tonoFac(f.estado)}>{et(f.estado)}</Insignia><span className="tabular-nums">{pesos(f.pendiente)}</span></li>
                ))}</ul>
              ) : <p className="text-sm text-muted-foreground">Nada vencido ni por vencer en 15 días.</p>}
            </section>
            <nav className="flex flex-wrap gap-2"><Link href={`/distribuidores/${elegido.distribuidor_id}`} className={BOTON.borde}>Ficha del distribuidor</Link><Link href={`/pedidos?d=${elegido.distribuidor_id}`} className={BOTON.borde}>Pedidos</Link></nav>
          </Hoja>
        )}
        {sp.pago && (
          <Hoja cerrar={url({ pago: undefined, pd: undefined })} sobre="Registrar" titulo="Pago recibido" bajada="Impacta en la cuenta al registrarlo. Los cheques entran solos a la cartera." ancho="lg">
            <FormPago distribuidores={ds ?? []} d={sp.pd} interno usuario={user.id} />
          </Hoja>
        )}
      </div>
    );
  }

  // ----- Cuenta de un distribuidor -----
  const verTodas = sp.facturas === 'todas';
  const paginaPagos = numeroPagina(sp.pagos_pagina);
  const [{ data: s }, movs, { data: pagos, count: totalPagos }, facturas, af] = await Promise.all([
    supabase.from('v_saldos').select('*').eq('distribuidor_id', d!).single(),
    // Todos los movimientos en tandas: el saldo acumulado de cada renglón necesita la cuenta completa.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    traerTodo<any>(() => supabase.from('cc_movimientos').select('*').eq('distribuidor_id', d!).order('fecha').order('created_at').order('id')),
    // pagos de a 50 por página (cada uno puede firmar el enlace de su comprobante)
    supabase.from('pagos').select('*', { count: 'exact' }).eq('distribuidor_id', d!).order('fecha', { ascending: false }).order('created_at', { ascending: false }).order('id').range(...rangoPagina(paginaPagos)),
    // las facturas pendientes (o todas) completas: antes las más viejas podían quedar fuera del tope
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    traerTodo<any>(() => {
      const q = supabase.from('v_facturas').select('*').eq('distribuidor_id', d!).order('vencimiento', { ascending: false }).order('id');
      return verTodas ? q : q.or('estado.is.null,estado.neq.pagada');
    }),
    resumenAFacturar(supabase, [d!]),
  ]);
  const enlacePagos = await enlacesComprobantes(supabase, (pagos ?? []).map((p) => p.comprobante_archivo));
  const facturasVisibles = facturas;
  let acum = 0;
  // el saldo acumulado se calcula con todos los movimientos; la pantalla muestra una página (o todos, para imprimir)
  const filas = (movs ?? []).map((m) => ({ ...m, saldo: (acum += Number(m.importe)) })).reverse();
  const todosMovs = sp.pagina === 'todas';
  const paginaMovs = numeroPagina(sp.pagina);
  const [desdeM, hastaM] = rangoPagina(paginaMovs);
  const filasVisibles = todosMovs ? filas : filas.slice(desdeM, hastaM + 1);
  const enlace = armarUrl('/cuenta-corriente', { d: interno ? d : undefined, facturas: sp.facturas, pagina: sp.pagina, pagos_pagina: sp.pagos_pagina });
  const hoyStr = hoy();

  const tarjeta = 'flex items-start gap-3 px-4 py-3 text-sm';

  return (
    <div className="font-svi">
      {interno && <Link href="/cuenta-corriente" className="mb-3 inline-flex min-h-[44px] items-center text-sm font-medium text-primary hover:underline md:min-h-0 print:hidden">← Todos los distribuidores</Link>}
      <Encabezado sobre="Red · Cobranzas"
        titulo={interno ? `Cuenta corriente · ${s?.distribuidor ?? ''}` : 'Mi cuenta corriente'}
        bajada={interno ? <>Plazo de pago: {s?.dias_pago ?? '—'} días · <Link href={`/distribuidores/${d}`} className="link">Ficha del distribuidor</Link></> : `Plazo de pago: ${s?.dias_pago ?? '—'} días`}
        acciones={<><Imprimir /><ExportarCSV nombre="cuenta-corriente" filas={filas.map((m) => ({ Fecha: m.fecha, Concepto: et(m.tipo), Detalle: m.descripcion ?? '', Comprobante: m.comprobante ?? '', Importe: m.importe, Vence: m.vencimiento ?? '', Saldo: m.saldo }))} /></>}
      />
      <Aviso sp={sp} />
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi etiqueta="Saldo" icono={Wallet} valor={pesos(s?.saldo)} />
        <Kpi etiqueta="Vencido" icono={TriangleAlert} valor={pesos(s?.vencido)} tono={Number(s?.vencido) > 0 ? 'peligro' : 'ok'} orden={1} />
        <Kpi etiqueta="A vencer" valor={pesos(Math.max(0, Number(s?.saldo ?? 0) - Number(s?.vencido ?? 0)))} orden={2} />
        <Kpi etiqueta="Crédito disponible" valor={pesos(s?.credito_disponible)} detalle={`Límite ${pesos(s?.limite_credito)}`} tono={Number(s?.credito_disponible) < 0 ? 'peligro' : 'neutro'} orden={3} />
      </div>
      {(af.consignacion_unidades > 0 || af.pedidos_unidades > 0) ? (
        <p className="mb-6 rounded-lg border border-warning/40 bg-warning/15 px-4 py-3 text-sm text-warning-foreground">
          A facturar (todavía no es deuda):{' '}
          {af.pedidos_unidades > 0 && <>pedidos entregados sin facturar por {pesos(af.pedidos_importe)}</>}
          {af.pedidos_unidades > 0 && af.consignacion_unidades > 0 && ' · '}
          {af.consignacion_unidades > 0 && <>consignación vendida por {pesos(af.consignacion_importe)} ({af.consignacion_unidades} u)</>}
          {interno && <> · <Link href="/cuenta-corriente/a-facturar" className="link">Facturar →</Link></>}
        </p>
      ) : null}

      <section className="mb-6">
        <div className="mb-2 flex flex-wrap items-center gap-1.5">
          <h2 className="mr-2 text-[15px] font-semibold">{verTodas ? 'Facturas' : 'Facturas pendientes'} <span className="font-normal text-muted-foreground">· {facturas.length}</span></h2>
          <Chip href={enlace({ facturas: undefined })} activo={!verTodas}>Pendientes</Chip>
          <Chip href={enlace({ facturas: 'todas' })} activo={verTodas}>Todas, incluidas las pagadas</Chip>
        </div>
        <ListaAdaptable
          vacio={facturasVisibles.length ? undefined : <Vacio titulo={verTodas ? 'Sin facturas' : 'No hay facturas pendientes'} />}
          tabla={
            <table className="tabla w-full text-sm">
              <thead><tr><th>Fecha</th><th>Comprobante</th><th>Vence</th><th className="num">Importe</th><th className="num">Pagado</th><th className="num">Pendiente</th><th>Estado</th></tr></thead>
              <tbody>
                {facturasVisibles.map((f) => (
                  <tr key={f.id}>
                    <td className="tabular-nums">{fecha(f.fecha)}</td>
                    <td>{et(f.tipo)} <span className="text-xs">{f.comprobante}</span><div className="max-w-xs truncate text-xs text-muted-foreground">{f.descripcion}</div></td>
                    <td className={`tabular-nums ${f.estado === 'vencida' ? 'text-destructive' : ''}`}>{fecha(f.vencimiento)}{f.dias_vencida ? <div className="text-xs">hace {f.dias_vencida} días</div> : null}</td>
                    <td className="num">{pesos(f.importe)}</td>
                    <td className="num text-success">{Number(f.cancelado) > 0 ? pesos(f.cancelado) : ''}</td>
                    <td className="num font-medium">{Number(f.pendiente) > 0 ? pesos(f.pendiente) : ''}</td>
                    <td><Insignia tono={tonoEstado(f.estado)}>{et(f.estado)}</Insignia></td>
                  </tr>
                ))}
              </tbody>
            </table>
          }
          tarjetas={facturasVisibles.map((f) => (
            <li key={f.id} className={tarjeta}>
              <span className="min-w-0 flex-1">
                <span className="block font-medium">{et(f.tipo)} {f.comprobante}</span>
                <span className={`block text-xs ${f.estado === 'vencida' ? 'text-destructive' : 'text-muted-foreground'}`}>{fecha(f.fecha)} · vence {fecha(f.vencimiento)}{f.dias_vencida ? ` · hace ${f.dias_vencida} días` : ''}</span>
                {f.descripcion && <span className="block truncate text-xs text-muted-foreground">{f.descripcion}</span>}
              </span>
              <span className="text-right">
                <span className="block font-medium tabular-nums">{pesos(Number(f.pendiente) > 0 ? f.pendiente : f.importe)}</span>
                <Insignia tono={tonoEstado(f.estado)}>{et(f.estado)}</Insignia>
              </span>
            </li>
          ))} />
        <p className="mt-2 text-xs text-muted-foreground">Los pagos y notas de crédito cancelan primero las facturas que vencen antes.</p>
      </section>

      <section className="mb-6">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[15px] font-semibold">Movimientos <span className="font-normal text-muted-foreground">· {filas.length}</span></h2>
          {filas.length > POR_PAGINA && <Link href={enlace({ pagina: todosMovs ? undefined : 'todas' })} scroll={false} className="link text-xs">{todosMovs ? 'Ver de a 50' : `Ver los ${filas.length} (para imprimir)`}</Link>}
        </div>
        <ListaAdaptable
          vacio={filas.length ? undefined : <Vacio titulo="Sin movimientos" />}
          tabla={
            <table className="tabla w-full text-sm">
              <thead><tr><th>Fecha</th><th>Concepto</th><th>Comprobante</th><th>Vence</th><th className="num">Debe</th><th className="num">Haber</th><th className="num">Saldo</th></tr></thead>
              <tbody>
                {filasVisibles.map((m) => (
                  <tr key={m.id}>
                    <td className="tabular-nums">{fecha(m.fecha)}</td>
                    <td>{et(m.tipo)}<div className="max-w-sm truncate text-xs text-muted-foreground">{m.descripcion}</div></td>
                    <td className="text-xs">{m.comprobante}</td>
                    <td className={`tabular-nums ${m.importe > 0 && m.vencimiento && m.vencimiento < hoyStr ? 'text-destructive' : ''}`}>{fecha(m.vencimiento)}</td>
                    <td className="num">{m.importe > 0 ? pesos(m.importe) : ''}</td>
                    <td className="num text-success">{m.importe < 0 ? pesos(-m.importe) : ''}</td>
                    <td className="num font-medium">{pesos(m.saldo)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          }
          tarjetas={filasVisibles.map((m) => (
            <li key={m.id} className={tarjeta}>
              <span className="min-w-0 flex-1">
                <span className="block font-medium">{et(m.tipo)}{m.comprobante ? <span className="font-normal text-muted-foreground"> · {m.comprobante}</span> : null}</span>
                <span className="block text-xs text-muted-foreground">{fecha(m.fecha)}{m.vencimiento ? <> · vence <span className={m.importe > 0 && m.vencimiento < hoyStr ? 'text-destructive' : ''}>{fecha(m.vencimiento)}</span></> : null}</span>
                {m.descripcion && <span className="block truncate text-xs text-muted-foreground">{m.descripcion}</span>}
              </span>
              <span className="text-right">
                <span className={`block font-medium tabular-nums ${m.importe < 0 ? 'text-success' : ''}`}>{m.importe < 0 ? `−${pesos(-m.importe)}` : `+${pesos(m.importe)}`}</span>
                <span className="block text-xs tabular-nums text-muted-foreground">saldo {pesos(m.saldo)}</span>
              </span>
            </li>
          ))} />
        {!todosMovs && <Paginador total={filas.length} pagina={paginaMovs} porPagina={POR_PAGINA} href={(n) => enlace({ pagina: n > 1 ? String(n) : undefined })} />}
      </section>

      <section className="mb-6">
        <h2 className="mb-2 text-[15px] font-semibold">Pagos <span className="font-normal text-muted-foreground">· {totalPagos ?? 0}</span></h2>
        <ListaAdaptable
          vacio={pagos?.length ? undefined : <Vacio titulo="Sin pagos registrados" />}
          tabla={
            <table className="tabla w-full text-sm">
              <thead><tr><th>Fecha</th><th>Tipo</th><th>Número</th><th>Banco</th><th>Vencimiento</th><th className="num">Importe</th><th>Estado</th><th>Comprobante</th></tr></thead>
              <tbody>
                {pagos?.map((p) => (
                  <tr key={p.id}>
                    <td className="tabular-nums">{fecha(p.fecha)}</td>
                    <td>{et(p.medio)}{p.notas && <div className="max-w-xs truncate text-xs text-muted-foreground">{p.notas}</div>}</td>
                    <td className="text-xs">{p.numero ?? '—'}</td>
                    <td className="text-xs">{p.banco ?? '—'}</td>
                    <td className="tabular-nums">{fecha(p.fecha_acreditacion)}</td>
                    <td className="num">{pesos(p.importe)}</td>
                    <td><Insignia tono={tonoEstado(p.estado)}>{et(p.estado)}</Insignia></td>
                    <td>{p.comprobante_archivo && enlacePagos.get(p.comprobante_archivo) ? <a href={enlacePagos.get(p.comprobante_archivo)} target="_blank" rel="noopener noreferrer" className="link text-xs">Ver</a> : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          }
          tarjetas={(pagos ?? []).map((p) => (
            <li key={p.id} className={tarjeta}>
              <span className="min-w-0 flex-1">
                <span className="block font-medium">{et(p.medio)}{p.numero ? <span className="font-normal text-muted-foreground"> · {p.numero}</span> : null}</span>
                <span className="block text-xs text-muted-foreground">{fecha(p.fecha)}{p.banco ? ` · ${p.banco}` : ''}{p.fecha_acreditacion ? ` · vence ${fecha(p.fecha_acreditacion)}` : ''}</span>
                {p.comprobante_archivo && enlacePagos.get(p.comprobante_archivo) && <a href={enlacePagos.get(p.comprobante_archivo)} target="_blank" rel="noopener noreferrer" className="link text-xs">Ver comprobante</a>}
              </span>
              <span className="text-right"><span className="block font-medium tabular-nums">{pesos(p.importe)}</span><Insignia tono={tonoEstado(p.estado)}>{et(p.estado)}</Insignia></span>
            </li>
          ))} />
        <Paginador total={totalPagos ?? 0} pagina={paginaPagos} porPagina={POR_PAGINA} href={(n) => enlace({ pagos_pagina: n > 1 ? String(n) : undefined })} />
      </section>

      <div className="grid gap-6 lg:grid-cols-2 print:hidden">
        <Panel titulo={interno ? 'Registrar pago recibido' : 'Informar un pago'} bajada={interno ? undefined : 'El pago se acredita en tu cuenta cuando lo confirmamos.'}>
          <FormPago distribuidores={ds ?? []} d={d} interno={interno} usuario={user.id} />
        </Panel>
        {interno && (
          <Panel titulo="Cargar factura o nota de crédito" bajada="Las facturas de pedidos se generan solas al entregar el pedido; usá esto para las que no salen de la app.">
            <form action={registrarComprobante} className="grid gap-3 sm:grid-cols-2">
              <input type="hidden" name="distribuidor_id" value={d} />
              <Campo etiqueta="Tipo">
                <select name="tipo" className={caja}>
                  <option value="factura">Factura (aumenta la deuda)</option>
                  <option value="nota_credito">Nota de crédito (a favor del distribuidor)</option>
                </select>
              </Campo>
              <Campo etiqueta="Número *"><input name="numero" required className={caja} placeholder="A-0001-00001234" /></Campo>
              <Campo etiqueta="Fecha"><input type="date" name="fecha" defaultValue={hoy()} className={caja} /></Campo>
              <Campo etiqueta="Importe *"><input type="number" name="importe" step="0.01" min={0.01} required inputMode="decimal" className={caja} /></Campo>
              <Campo etiqueta="Vencimiento" ayuda={`Si lo dejás vacío: fecha + ${s?.dias_pago ?? 30} días (plazo del distribuidor). No aplica a notas de crédito.`}>
                <input type="date" name="vencimiento" className={caja} />
              </Campo>
              <Campo etiqueta="Descripción"><input name="descripcion" className={caja} placeholder="Flete, factura anterior al sistema…" /></Campo>
              <div><EnviarSvi>Registrar comprobante</EnviarSvi></div>
            </form>
          </Panel>
        )}
        {interno && (
          <Panel titulo="Ajuste de cuenta" bajada="Para cargar la deuda que ya tiene hoy, usá un débito “Saldo inicial” con su vencimiento.">
            <form action={ajusteCuenta} className="grid gap-3 sm:grid-cols-2">
              <input type="hidden" name="distribuidor_id" value={d} />
              <Campo etiqueta="Tipo">
                <select name="signo" className={caja}>
                  <option value="debito">Débito (aumenta la deuda)</option>
                  <option value="credito">Crédito (a favor del distribuidor)</option>
                </select>
              </Campo>
              <Campo etiqueta="Importe *"><input type="number" name="importe" step="0.01" min={0.01} required inputMode="decimal" className={caja} /></Campo>
              <Campo etiqueta="Vencimiento"><input type="date" name="vencimiento" className={caja} /></Campo>
              <Campo etiqueta="Comprobante"><input name="comprobante" className={caja} /></Campo>
              <div className="sm:col-span-2"><Campo etiqueta="Descripción *"><input name="descripcion" required className={caja} placeholder="Saldo inicial, flete, interés por mora, bonificación…" /></Campo></div>
              <div><EnviarSvi variante="borde">Registrar ajuste</EnviarSvi></div>
            </form>
          </Panel>
        )}
      </div>
    </div>
  );
}
