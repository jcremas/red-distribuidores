import Link from 'next/link';
import { sesion } from '@/lib/auth';
import { cartera as carteraVendedor } from '@/lib/cartera';
import { FiltroCartera } from '@/components/cartera';
import { MEDIOS, et, fecha, hoy, pesos } from '@/lib/format';
import { Aviso, Badge, Campo, Card, Filtros, PageHeader, Stat, Tabla, Vacio } from '@/components/ui';
import { Enviar, ExportarCSV, Imprimir } from '@/components/client';
import { ComprobantePago } from '@/components/comprobante-pago';
import { enlacesComprobantes } from '@/lib/comprobantes';
import { ajusteCuenta, registrarComprobante, registrarPago, revisarPago } from '../acciones';
import { BotonValor } from '@/components/boton-valor';

const masDias = (n: number) => {
  const d = new Date(hoy() + 'T12:00:00');
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
};

function FormPago({ distribuidores, d, interno, usuario }: { distribuidores: { id: string; razon_social: string }[]; d?: string; interno: boolean; usuario: string }) {
  return (
    <form action={registrarPago} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {interno ? (
        <Campo label="Distribuidor *">
          <select name="distribuidor_id" required defaultValue={d ?? ''} className="input w-full">
            <option value="">Elegí…</option>
            {distribuidores.map((x) => <option key={x.id} value={x.id}>{x.razon_social}</option>)}
          </select>
        </Campo>
      ) : (
        <input type="hidden" name="distribuidor_id" value={d ?? ''} />
      )}
      <Campo label="Fecha del pago"><input type="date" name="fecha" defaultValue={hoy()} className="input w-full" /></Campo>
      <Campo label="Importe *"><input type="number" name="importe" step="0.01" min={0.01} required className="input w-full" /></Campo>
      <Campo label="Tipo de pago">
        <select name="medio" className="input w-full">{MEDIOS.map((m) => <option key={m} value={m}>{et(m)}</option>)}</select>
      </Campo>
      <Campo label="Número" ayuda="N° de cheque, operación o comprobante. Obligatorio en cheques."><input name="numero" className="input w-full" /></Campo>
      <Campo label="Banco"><input name="banco" className="input w-full" /></Campo>
      <Campo label="Vencimiento" ayuda="Fecha de cobro del cheque / eCheq. Obligatoria en cheques."><input type="date" name="fecha_acreditacion" className="input w-full" /></Campo>
      <Campo label="Notas"><input name="notas" className="input w-full" /></Campo>
      <div className="sm:col-span-2 lg:col-span-4">
        <span className="mb-1 block text-xs font-medium text-neutral-600">Comprobante (foto o captura de la transferencia, opcional)</span>
        <ComprobantePago usuario={usuario} />
      </div>
      <div><Enviar>{interno ? 'Registrar pago' : 'Informar pago'}</Enviar></div>
    </form>
  );
}

export default async function CuentaCorriente({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; d?: string; facturas?: string; v?: string }> }) {
  const sp = await searchParams;
  const { supabase, interno, user } = await sesion();
  const { data: ds } = await supabase.from('distribuidores').select('id,razon_social').order('razon_social');
  const d = interno ? sp.d : ds?.[0]?.id;

  // ----- Resumen de toda la red (interno sin filtro) -----
  if (interno && !d) {
    const c = await carteraVendedor(supabase, sp.v, user.id);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const deCartera = <Q,>(q: Q): Q => (c.ids ? (q as any).in('distribuidor_id', c.ids) : q);
    const [{ data: saldos }, { data: pendientes }, { data: cartera }, { data: vencimientos }] = await Promise.all([
      deCartera(supabase.from('v_saldos').select('*').order('saldo', { ascending: false })),
      deCartera(supabase.from('pagos').select('*, distribuidores(razon_social)').eq('estado', 'informado').order('fecha')),
      deCartera(supabase.from('pagos').select('*, distribuidores(razon_social)').in('medio', ['echeq', 'cheque']).eq('estado', 'confirmado').gte('fecha_acreditacion', hoy()).order('fecha_acreditacion')),
      deCartera(supabase.from('v_facturas').select('*').gt('pendiente', 0).lte('vencimiento', masDias(15)).order('vencimiento').limit(100)),
    ]);
    const [{ data: pedAF }, { data: consAF }] = await Promise.all([
      deCartera(supabase.from('v_pedidos_a_facturar').select('importe').eq('estado', 'entregado')),
      deCartera(supabase.from('v_consignacion_a_facturar').select('importe').limit(5000)),
    ]);
    const enlacePend = await enlacesComprobantes(supabase, (pendientes ?? []).map((p) => p.comprobante_archivo));
    const aFacturar = [...(pedAF ?? []), ...(consAF ?? [])].reduce((s, x) => s + Number(x.importe), 0);
    const tot = (k: string) => (saldos ?? []).reduce((s, r) => s + Number(r[k] ?? 0), 0);
    return (
      <>
        <PageHeader titulo="Cuenta corriente" sub="Cuánto te debe cada distribuidor, qué está vencido y qué pagos faltan confirmar"
          acciones={<ExportarCSV nombre="saldos" filas={(saldos ?? []).map((s) => ({ Distribuidor: s.distribuidor, Saldo: s.saldo, Vencido: s.vencido, 'Limite credito': s.limite_credito, 'Ultimo pago': s.ultimo_pago ?? '' }))} />} />
        <Aviso sp={sp} />
        {c.vendedores.length > 0 && (
          <Filtros>
            <FiltroCartera c={c} />
            <button className="btn-sec">Filtrar</button>
          </Filtros>
        )}
        <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Stat label="Total adeudado" valor={pesos(tot('saldo'))} detalle="Facturado y no cobrado" />
          <Stat label="Vencido" valor={pesos(tot('vencido'))} tono={tot('vencido') > 0 ? 'alerta' : 'ok'} />
          <Stat label="Cheques en cartera" valor={pesos((cartera ?? []).reduce((s, c) => s + Number(c.importe), 0))} detalle={`${cartera?.length ?? 0} cheques a cobrar`} href="/cheques" />
          <Stat label="A facturar (todavía no es deuda)" valor={pesos(aFacturar)} detalle="Pedidos entregados y consignación vendida" tono={aFacturar > 0 ? 'alerta' : 'ok'} href="/cuenta-corriente/a-facturar" />
        </div>
        <Card titulo="Saldos por distribuidor">
          <Tabla>
            <thead><tr><th>Distribuidor</th><th className="num">Saldo</th><th className="num">Vencido</th><th className="num">A vencer</th><th className="num">Límite</th><th className="num">Disponible</th><th>Último pago</th></tr></thead>
            <tbody>
              {saldos?.map((s) => (
                <tr key={s.distribuidor_id}>
                  <td><Link href={`?d=${s.distribuidor_id}`} className="link">{s.distribuidor}</Link></td>
                  <td className="num font-medium">{pesos(s.saldo)}</td>
                  <td className={`num ${s.vencido > 0 ? 'font-medium text-red-700' : ''}`}>{pesos(s.vencido)}</td>
                  <td className="num">{pesos(Math.max(0, s.saldo - s.vencido))}</td>
                  <td className="num">{pesos(s.limite_credito)}</td>
                  <td className={`num ${s.credito_disponible < 0 ? 'text-red-700' : ''}`}>{pesos(s.credito_disponible)}</td>
                  <td>{fecha(s.ultimo_pago)}</td>
                </tr>
              ))}
            </tbody>
          </Tabla>
        </Card>
        <div className="mt-6 grid gap-6 lg:grid-cols-2">
          <Card titulo={`Pagos informados por confirmar (${pendientes?.length ?? 0})`}>
            {pendientes?.length ? (
              <ul className="divide-y divide-neutral-100 text-sm">
                {pendientes.map((p) => (
                  <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <span>
                      <b>{p.distribuidores?.razon_social}</b> · {fecha(p.fecha)} · {et(p.medio)} {p.numero} {p.banco && `· ${p.banco}`}
                      <div className="font-medium">{pesos(p.importe)}</div>
                      {p.comprobante_archivo && enlacePend.get(p.comprobante_archivo) && (
                        <a href={enlacePend.get(p.comprobante_archivo)} target="_blank" rel="noopener noreferrer" className="link text-xs">Ver comprobante</a>
                      )}
                    </span>
                    <form action={revisarPago} className="flex gap-2">
                      <input type="hidden" name="id" value={p.id} />
                      <BotonValor name="estado" value="confirmado" className="btn">Confirmar</BotonValor>
                      <BotonValor name="estado" value="rechazado" className="btn-peligro">Rechazar</BotonValor>
                    </form>
                  </li>
                ))}
              </ul>
            ) : <Vacio>No hay pagos pendientes de confirmar.</Vacio>}
          </Card>
          <Card titulo="Cheques / eCheqs en cartera">
            {cartera?.length ? (
              <Tabla>
                <thead><tr><th>Cobro</th><th>Distribuidor</th><th>Banco / N°</th><th className="num">Importe</th></tr></thead>
                <tbody>
                  {cartera.map((c) => (
                    <tr key={c.id}><td>{fecha(c.fecha_acreditacion)}</td><td>{c.distribuidores?.razon_social}</td><td className="text-xs">{c.banco} {c.numero}</td><td className="num">{pesos(c.importe)}</td></tr>
                  ))}
                </tbody>
              </Tabla>
            ) : <Vacio>Sin cheques a cobrar.</Vacio>}
          </Card>
        </div>
        <Card titulo="Facturas vencidas y por vencer en los próximos 15 días" className="mt-6">
          {vencimientos?.length ? (
            <Tabla>
              <thead><tr><th>Vence</th><th>Distribuidor</th><th>Comprobante</th><th className="num">Importe</th><th className="num">Pendiente</th><th>Estado</th></tr></thead>
              <tbody>
                {vencimientos.map((f) => (
                  <tr key={f.id}>
                    <td className={f.estado === 'vencida' ? 'text-red-700' : ''}>{fecha(f.vencimiento)}{f.dias_vencida ? <div className="text-xs">hace {f.dias_vencida} días</div> : null}</td>
                    <td><Link href={`?d=${f.distribuidor_id}`} className="link">{f.distribuidor}</Link></td>
                    <td className="text-xs">{et(f.tipo)} {f.comprobante}</td>
                    <td className="num">{pesos(f.importe)}</td>
                    <td className="num font-medium">{pesos(f.pendiente)}</td>
                    <td><Badge estado={f.estado}>{et(f.estado)}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </Tabla>
          ) : <Vacio>No hay facturas vencidas ni por vencer en los próximos 15 días.</Vacio>}
        </Card>
        <Card titulo="Registrar pago recibido" className="mt-6"><FormPago distribuidores={ds ?? []} interno usuario={user.id} /></Card>
      </>
    );
  }

  // ----- Cuenta de un distribuidor -----
  const [{ data: s }, { data: movs }, { data: pagos }, { data: facturas }, { data: consAF }, { data: pedAF }] = await Promise.all([
    supabase.from('v_saldos').select('*').eq('distribuidor_id', d!).single(),
    supabase.from('cc_movimientos').select('*').eq('distribuidor_id', d!).order('fecha').order('created_at'),
    supabase.from('pagos').select('*').eq('distribuidor_id', d!).order('fecha', { ascending: false }).order('created_at', { ascending: false }).limit(100),
    supabase.from('v_facturas').select('*').eq('distribuidor_id', d!).order('vencimiento', { ascending: false }).limit(200),
    supabase.from('v_consignacion_a_facturar').select('importe,cantidad').eq('distribuidor_id', d!).limit(5000),
    supabase.from('v_pedidos_a_facturar').select('importe').eq('distribuidor_id', d!).eq('estado', 'entregado'),
  ]);
  const enlacePagos = await enlacesComprobantes(supabase, (pagos ?? []).map((p) => p.comprobante_archivo));
  const [verTodas, pendientesFact] = [sp.facturas === 'todas', (facturas ?? []).filter((f) => f.estado !== 'pagada')];
  const facturasVisibles = verTodas ? facturas ?? [] : pendientesFact;
  let acum = 0;
  const filas = (movs ?? []).map((m) => ({ ...m, saldo: (acum += Number(m.importe)) })).reverse();
  const hoyStr = hoy();

  return (
    <>
      <PageHeader
        titulo={interno ? `Cuenta corriente · ${s?.distribuidor ?? ''}` : 'Mi cuenta corriente'}
        sub={interno ? <Link href="/cuenta-corriente" className="link">← Todos los distribuidores</Link> : `Plazo de pago: ${s?.dias_pago ?? '—'} días`}
        acciones={<><Imprimir /><ExportarCSV nombre="cuenta-corriente" filas={filas.map((m) => ({ Fecha: m.fecha, Concepto: et(m.tipo), Detalle: m.descripcion ?? '', Comprobante: m.comprobante ?? '', Importe: m.importe, Vence: m.vencimiento ?? '', Saldo: m.saldo }))} /></>}
      />
      <Aviso sp={sp} />
      <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Saldo" valor={pesos(s?.saldo)} />
        <Stat label="Vencido" valor={pesos(s?.vencido)} tono={Number(s?.vencido) > 0 ? 'alerta' : 'ok'} />
        <Stat label="A vencer" valor={pesos(Math.max(0, Number(s?.saldo ?? 0) - Number(s?.vencido ?? 0)))} />
        <Stat label="Crédito disponible" valor={pesos(s?.credito_disponible)} detalle={`Límite ${pesos(s?.limite_credito)}`} tono={Number(s?.credito_disponible) < 0 ? 'alerta' : 'neutro'} />
      </div>
      {(consAF?.length || pedAF?.length) ? (
        <p className="mb-6 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          A facturar (todavía no es deuda):{' '}
          {!!pedAF?.length && <>pedidos entregados sin facturar por {pesos(pedAF.reduce((x, r) => x + Number(r.importe), 0))}</>}
          {!!pedAF?.length && !!consAF?.length && ' · '}
          {!!consAF?.length && <>consignación vendida por {pesos(consAF.reduce((x, r) => x + Number(r.importe), 0))} ({consAF.reduce((x, r) => x + Number(r.cantidad), 0)} u)</>}
          {interno && <> · <Link href="/cuenta-corriente/a-facturar" className="link">Facturar →</Link></>}
        </p>
      ) : null}
      <Card
        titulo={verTodas ? `Facturas (${facturas?.length ?? 0})` : `Facturas pendientes (${pendientesFact.length})`}
        className="mb-6"
        acciones={
          <Link href={`?${interno ? `d=${d}&` : ''}${verTodas ? '' : 'facturas=todas'}`} className="link text-xs">
            {verTodas ? 'Ver solo pendientes' : 'Ver todas, incluidas las pagadas'}
          </Link>
        }
      >
        <Tabla>
          <thead><tr><th>Fecha</th><th>Comprobante</th><th>Vence</th><th className="num">Importe</th><th className="num">Pagado</th><th className="num">Pendiente</th><th>Estado</th></tr></thead>
          <tbody>
            {facturasVisibles.map((f) => (
              <tr key={f.id}>
                <td>{fecha(f.fecha)}</td>
                <td>{et(f.tipo)} <span className="text-xs">{f.comprobante}</span><div className="max-w-xs truncate text-xs text-neutral-400">{f.descripcion}</div></td>
                <td className={f.estado === 'vencida' ? 'text-red-700' : ''}>{fecha(f.vencimiento)}{f.dias_vencida ? <div className="text-xs">hace {f.dias_vencida} días</div> : null}</td>
                <td className="num">{pesos(f.importe)}</td>
                <td className="num text-emerald-700">{Number(f.cancelado) > 0 ? pesos(f.cancelado) : ''}</td>
                <td className="num font-medium">{Number(f.pendiente) > 0 ? pesos(f.pendiente) : ''}</td>
                <td><Badge estado={f.estado}>{et(f.estado)}</Badge></td>
              </tr>
            ))}
          </tbody>
        </Tabla>
        {!facturasVisibles.length && <Vacio>{verTodas ? 'Sin facturas.' : 'No hay facturas pendientes.'}</Vacio>}
        <p className="mt-2 text-xs text-neutral-500">Los pagos y notas de crédito cancelan primero las facturas que vencen antes.</p>
      </Card>

      <Card titulo="Movimientos">
        <Tabla>
          <thead><tr><th>Fecha</th><th>Concepto</th><th>Comprobante</th><th>Vence</th><th className="num">Debe</th><th className="num">Haber</th><th className="num">Saldo</th></tr></thead>
          <tbody>
            {filas.map((m) => (
              <tr key={m.id}>
                <td>{fecha(m.fecha)}</td>
                <td>{et(m.tipo)}<div className="max-w-sm truncate text-xs text-neutral-400">{m.descripcion}</div></td>
                <td className="text-xs">{m.comprobante}</td>
                <td className={m.importe > 0 && m.vencimiento && m.vencimiento < hoyStr ? 'text-red-700' : ''}>{fecha(m.vencimiento)}</td>
                <td className="num">{m.importe > 0 ? pesos(m.importe) : ''}</td>
                <td className="num text-emerald-700">{m.importe < 0 ? pesos(-m.importe) : ''}</td>
                <td className="num font-medium">{pesos(m.saldo)}</td>
              </tr>
            ))}
          </tbody>
        </Tabla>
        {!filas.length && <Vacio>Sin movimientos.</Vacio>}
      </Card>

      <Card titulo="Pagos" className="mt-6">
        <Tabla>
          <thead><tr><th>Fecha</th><th>Tipo</th><th>Número</th><th>Banco</th><th>Vencimiento</th><th className="num">Importe</th><th>Estado</th><th>Comprobante</th></tr></thead>
          <tbody>
            {pagos?.map((p) => (
              <tr key={p.id}>
                <td>{fecha(p.fecha)}</td>
                <td>{et(p.medio)}{p.notas && <div className="max-w-xs truncate text-xs text-neutral-400">{p.notas}</div>}</td>
                <td className="text-xs">{p.numero ?? '—'}</td>
                <td className="text-xs">{p.banco ?? '—'}</td>
                <td>{fecha(p.fecha_acreditacion)}</td>
                <td className="num">{pesos(p.importe)}</td>
                <td><Badge estado={p.estado}>{et(p.estado)}</Badge></td>
                <td>{p.comprobante_archivo && enlacePagos.get(p.comprobante_archivo) ? <a href={enlacePagos.get(p.comprobante_archivo)} target="_blank" rel="noopener noreferrer" className="link text-xs">Ver</a> : '—'}</td>
              </tr>
            ))}
          </tbody>
        </Tabla>
        {!pagos?.length && <Vacio>Sin pagos registrados.</Vacio>}
      </Card>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card titulo={interno ? 'Registrar pago recibido' : 'Informar un pago'}>
          <FormPago distribuidores={ds ?? []} d={d} interno={interno} usuario={user.id} />
          {!interno && <p className="mt-2 text-xs text-neutral-500">El pago se acredita en tu cuenta cuando lo confirmamos.</p>}
        </Card>
        {interno && (
          <Card titulo="Cargar factura o nota de crédito">
            <form action={registrarComprobante} className="grid gap-3 sm:grid-cols-2">
              <input type="hidden" name="distribuidor_id" value={d} />
              <Campo label="Tipo">
                <select name="tipo" className="input w-full">
                  <option value="factura">Factura (aumenta la deuda)</option>
                  <option value="nota_credito">Nota de crédito (a favor del distribuidor)</option>
                </select>
              </Campo>
              <Campo label="Número *"><input name="numero" required className="input w-full" placeholder="A-0001-00001234" /></Campo>
              <Campo label="Fecha"><input type="date" name="fecha" defaultValue={hoy()} className="input w-full" /></Campo>
              <Campo label="Importe *"><input type="number" name="importe" step="0.01" min={0.01} required className="input w-full" /></Campo>
              <Campo label="Vencimiento" ayuda={`Si lo dejás vacío: fecha + ${s?.dias_pago ?? 30} días (plazo del distribuidor). No aplica a notas de crédito.`}>
                <input type="date" name="vencimiento" className="input w-full" />
              </Campo>
              <Campo label="Descripción"><input name="descripcion" className="input w-full" placeholder="Flete, factura anterior al sistema…" /></Campo>
              <div><Enviar>Registrar comprobante</Enviar></div>
            </form>
            <p className="mt-2 text-xs text-neutral-500">Las facturas de pedidos se generan solas al entregar el pedido; usá esto para las que no salen de la app.</p>
          </Card>
        )}
        {interno && (
          <Card titulo="Ajuste de cuenta">
            <form action={ajusteCuenta} className="grid gap-3 sm:grid-cols-2">
              <input type="hidden" name="distribuidor_id" value={d} />
              <Campo label="Tipo">
                <select name="signo" className="input w-full">
                  <option value="debito">Débito (aumenta la deuda)</option>
                  <option value="credito">Crédito (a favor del distribuidor)</option>
                </select>
              </Campo>
              <Campo label="Importe *"><input type="number" name="importe" step="0.01" min={0.01} required className="input w-full" /></Campo>
              <Campo label="Vencimiento"><input type="date" name="vencimiento" className="input w-full" /></Campo>
              <Campo label="Comprobante"><input name="comprobante" className="input w-full" /></Campo>
              <Campo label="Descripción *" className="sm:col-span-2"><input name="descripcion" required className="input w-full" placeholder="Saldo inicial, flete, interés por mora, bonificación…" /></Campo>
              <div><Enviar variante="secundario">Registrar ajuste</Enviar></div>
            </form>
            <p className="mt-2 text-xs text-neutral-500">Para cargar la deuda que ya tiene hoy, usá un débito “Saldo inicial” con su vencimiento.</p>
          </Card>
        )}
      </div>
    </>
  );
}
