import Link from 'next/link';
import { sesion } from '@/lib/auth';
import { MEDIOS, et, fecha, hoy, pesos } from '@/lib/format';
import { Aviso, Badge, Campo, Card, PageHeader, Stat, Tabla, Vacio } from '@/components/ui';
import { Enviar, ExportarCSV, Imprimir } from '@/components/client';
import { ajusteCuenta, registrarPago, revisarPago } from '../acciones';

function FormPago({ distribuidores, d, interno }: { distribuidores: { id: string; razon_social: string }[]; d?: string; interno: boolean }) {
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
      <Campo label="Fecha"><input type="date" name="fecha" defaultValue={hoy()} className="input w-full" /></Campo>
      <Campo label="Importe *"><input type="number" name="importe" step="0.01" min={0.01} required className="input w-full" /></Campo>
      <Campo label="Medio">
        <select name="medio" className="input w-full">{MEDIOS.map((m) => <option key={m} value={m}>{et(m)}</option>)}</select>
      </Campo>
      <Campo label="N° (transferencia / cheque)"><input name="numero" className="input w-full" /></Campo>
      <Campo label="Banco"><input name="banco" className="input w-full" /></Campo>
      <Campo label="Fecha de cobro (cheques)"><input type="date" name="fecha_acreditacion" className="input w-full" /></Campo>
      <Campo label="Notas"><input name="notas" className="input w-full" /></Campo>
      <div><Enviar>{interno ? 'Registrar pago' : 'Informar pago'}</Enviar></div>
    </form>
  );
}

export default async function CuentaCorriente({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; d?: string }> }) {
  const sp = await searchParams;
  const { supabase, interno } = await sesion();
  const { data: ds } = await supabase.from('distribuidores').select('id,razon_social').order('razon_social');
  const d = interno ? sp.d : ds?.[0]?.id;

  // ----- Resumen de toda la red (interno sin filtro) -----
  if (interno && !d) {
    const [{ data: saldos }, { data: pendientes }, { data: cartera }] = await Promise.all([
      supabase.from('v_saldos').select('*').order('saldo', { ascending: false }),
      supabase.from('pagos').select('*, distribuidores(razon_social)').eq('estado', 'informado').order('fecha'),
      supabase.from('pagos').select('*, distribuidores(razon_social)').in('medio', ['echeq', 'cheque']).eq('estado', 'confirmado').gte('fecha_acreditacion', hoy()).order('fecha_acreditacion'),
    ]);
    const tot = (k: string) => (saldos ?? []).reduce((s, r) => s + Number(r[k] ?? 0), 0);
    return (
      <>
        <PageHeader titulo="Cuenta corriente" sub="Cuánto te debe cada distribuidor, qué está vencido y qué pagos faltan confirmar"
          acciones={<ExportarCSV nombre="saldos" filas={(saldos ?? []).map((s) => ({ Distribuidor: s.distribuidor, Saldo: s.saldo, Vencido: s.vencido, 'Limite credito': s.limite_credito, 'Ultimo pago': s.ultimo_pago ?? '' }))} />} />
        <Aviso sp={sp} />
        <div className="mb-6 grid gap-3 sm:grid-cols-3">
          <Stat label="Total adeudado" valor={pesos(tot('saldo'))} />
          <Stat label="Vencido" valor={pesos(tot('vencido'))} tono={tot('vencido') > 0 ? 'alerta' : 'ok'} />
          <Stat label="Cheques en cartera" valor={pesos((cartera ?? []).reduce((s, c) => s + Number(c.importe), 0))} detalle={`${cartera?.length ?? 0} cheques a cobrar`} />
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
                    </span>
                    <form action={revisarPago} className="flex gap-2">
                      <input type="hidden" name="id" value={p.id} />
                      <button name="estado" value="confirmado" className="btn">Confirmar</button>
                      <button name="estado" value="rechazado" className="btn-peligro">Rechazar</button>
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
        <Card titulo="Registrar pago recibido" className="mt-6"><FormPago distribuidores={ds ?? []} interno /></Card>
      </>
    );
  }

  // ----- Cuenta de un distribuidor -----
  const [{ data: s }, { data: movs }, { data: pagos }] = await Promise.all([
    supabase.from('v_saldos').select('*').eq('distribuidor_id', d!).single(),
    supabase.from('cc_movimientos').select('*').eq('distribuidor_id', d!).order('fecha').order('created_at'),
    supabase.from('pagos').select('*').eq('distribuidor_id', d!).neq('estado', 'confirmado').order('fecha', { ascending: false }).limit(10),
  ]);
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

      {!!pagos?.length && (
        <Card titulo="Pagos informados" className="mt-6">
          <ul className="text-sm">
            {pagos.map((p) => (
              <li key={p.id} className="flex justify-between py-1">
                <span>{fecha(p.fecha)} · {et(p.medio)} {p.numero} · {pesos(p.importe)}</span>
                <Badge estado={p.estado}>{et(p.estado)}</Badge>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card titulo={interno ? 'Registrar pago recibido' : 'Informar un pago'}>
          <FormPago distribuidores={ds ?? []} d={d} interno={interno} />
          {!interno && <p className="mt-2 text-xs text-neutral-500">El pago se acredita en tu cuenta cuando lo confirmamos.</p>}
        </Card>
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
