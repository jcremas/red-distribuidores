import Link from 'next/link';
import { traerTodo } from '@/lib/traer-todo';
import { resumenAFacturar } from '@/lib/resumenes';
import { sesionInterna } from '@/lib/auth';
import { et, fecha, hoy, nf, pesos } from '@/lib/format';
import { Aviso } from '@/components/ui';
import { Enviar, ExportarCSV } from '@/components/client';
import { BOTON, Encabezado, Panel, Vacio } from '@/components/svi/pagina';
import { Kpi } from '@/components/svi/kpi';
import { Insignia } from '@/components/svi/insignias';
import { EnviarSvi } from '@/components/svi/enviar';
import { Campo, Hoja } from '@/components/svi/hoja';
import { ListaAdaptable } from '@/components/svi/lista';

const caja = 'h-11 w-full rounded-lg border border-border bg-card px-3 text-sm text-foreground md:h-9';
import { Barras } from '@/components/Barras';
import { guardarCuentaFondos, guardarIngresoPrevisto, marcarIngresoPrevisto, registrarSaldoFondos } from '../acciones';

type SP = { ok?: string; error?: string; h?: string; p?: string; pct?: string; dias?: string; ver?: string };
type Periodo = {
  inicio: string; cobros: number; cheques_terceros: number; otros_ingresos: number; proveedores: number;
  pendientes: number; cheques_propios: number; ingresos: number; egresos: number; neto: number;
};
type Mov = { fecha: string; tipo: string; origen: string; concepto: string; importe: number; vencido: boolean; ref: string };

const sumarDias = (d: string, n: number) => {
  const x = new Date(d + 'T12:00:00');
  x.setDate(x.getDate() + n);
  return x.toISOString().slice(0, 10);
};
const sumarMeses = (d: string, n: number) => {
  const x = new Date(d + 'T12:00:00');
  x.setMonth(x.getMonth() + n);
  return x.toISOString().slice(0, 10);
};
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const corto = (d: string, mes: boolean) => (mes ? `${MESES[Number(d.slice(5, 7)) - 1]} ${d.slice(2, 4)}` : `${d.slice(8, 10)}/${d.slice(5, 7)}`);
const enMiles = (n: number) => `${nf(Math.round(n / 1000))} mil`;
const ORIGENES = ['cobros', 'cheques_terceros', 'otros_ingresos', 'proveedores', 'pendientes', 'cheques_propios'] as const;

export default async function Cashflow({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const meses = [3, 6, 12].includes(Number(sp.h)) ? Number(sp.h) : 6;
  const porMes = sp.p === 'mes';
  const pct = [0, 25, 50, 75, 100].includes(Number(sp.pct ?? 50)) ? Number(sp.pct ?? 50) : 50;
  const dias = [7, 15, 30, 60, 90].includes(Number(sp.dias)) ? Number(sp.dias) : 15;
  const h = hoy();
  const hasta = sumarMeses(h, meses);
  const params = { p_hasta: hasta, p_pct_vencido: pct, p_dias_vencido: dias };
  const qs = new URLSearchParams({ h: String(meses), p: porMes ? 'mes' : 'semana', pct: String(pct), dias: String(dias) }).toString();

  const { supabase } = await sesionInterna();
  const finVer = sp.ver ? (porMes ? sumarDias(sumarMeses(sp.ver, 1), -1) : sumarDias(sp.ver, 6)) : null;
  const [{ data: resumen, error }, { data: cuentas }, { data: ingresos }, { data: detalle }, af] = await Promise.all([
    supabase.rpc('cashflow_resumen', { ...params, p_periodo: porMes ? 'mes' : 'semana' }),
    supabase.from('v_saldos_fondos').select('*').order('activa', { ascending: false }).order('nombre'),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    traerTodo<any>(() => supabase.from('ingresos_previstos').select('*').eq('realizado', false).order('fecha').order('id')).then((data) => ({ data })),
    sp.ver && finVer
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      ? traerTodo<any>(() => supabase.rpc('cashflow_movimientos', { ...params, p_hasta: finVer < hasta ? finVer : hasta }).gte('fecha', sp.ver).order('fecha').order('origen').order('ref').order('concepto')).then((data) => ({ data }))
      : Promise.resolve({ data: null }),
    resumenAFacturar(supabase),
  ]);
  const aFacturar = af.pedidos_importe + af.consignacion_importe;

  const activas = (cuentas ?? []).filter((c) => c.activa);
  const disponible = activas.reduce((s, c) => s + Number(c.saldo), 0);
  const fechas = activas.map((c) => c.fecha).filter(Boolean) as string[];
  const masVieja = fechas.length ? fechas.reduce((a, b) => (a < b ? a : b)) : null;
  const desactualizado = !activas.length || activas.some((c) => !c.fecha) || (masVieja !== null && masVieja < sumarDias(h, -7));

  let saldo = disponible;
  const filas = ((resumen ?? []) as Periodo[]).map((r) => {
    const ini = saldo;
    saldo += Number(r.neto);
    return { ...r, saldo_inicial: ini, saldo_final: saldo };
  });
  const totIng = filas.reduce((s, r) => s + Number(r.ingresos), 0);
  const totEgr = filas.reduce((s, r) => s + Number(r.egresos), 0);
  const minimo = filas.reduce<(typeof filas)[number] | null>((m, r) => (!m || r.saldo_final < m.saldo_final ? r : m), null);
  const primerNegativo = filas.find((r) => r.saldo_final < 0);
  const nombrePeriodo = (d: string) => (porMes ? `${MESES[Number(d.slice(5, 7)) - 1]} ${d.slice(0, 4)}` : `semana del ${fecha(d)}`);

  const volverA = `/cashflow?${qs}`;
  const conMovimiento = (r: { ingresos: number; egresos: number }) => Number(r.ingresos) > 0 || Number(r.egresos) > 0;
  const nombreOrigen = ['Cobro facturas', 'Cheques terceros', 'Otros ingresos', 'Proveedores', 'Pendientes', 'Cheques propios'];

  return (
    <div className="font-svi">
      <Encabezado sobre="Administración · Finanzas"
        titulo="Cashflow"
        bajada="Proyección de caja: lo disponible hoy, lo que vamos a cobrar y lo que vamos a pagar"
        acciones={
          <ExportarCSV
            nombre={`cashflow-${h}`}
            filas={filas.map((r) => ({
              Desde: r.inicio, 'Saldo inicial': r.saldo_inicial, 'Cobro de facturas': r.cobros, 'Cheques de terceros': r.cheques_terceros,
              'Otros ingresos': r.otros_ingresos, 'Facturas de proveedores': r.proveedores, 'Pendientes de pago': r.pendientes,
              'Cheques propios': r.cheques_propios, Neto: r.neto, 'Saldo final': r.saldo_final,
            }))}
          />
        }
      />
      <Aviso sp={{ ok: sp.ok, error: sp.error ?? error?.message }} />

      <form action="/cashflow" className="mb-5 grid grid-cols-2 gap-3 rounded-xl border border-border bg-card p-3 sm:flex sm:flex-wrap sm:items-end print:hidden">
        <label className="text-xs text-muted-foreground">Horizonte
          <select name="h" defaultValue={meses} className={`mt-1 ${caja}`}>{[3, 6, 12].map((m) => <option key={m} value={m}>{m} meses</option>)}</select>
        </label>
        <label className="text-xs text-muted-foreground">Ver por
          <select name="p" defaultValue={porMes ? 'mes' : 'semana'} className={`mt-1 ${caja}`}><option value="semana">Semana</option><option value="mes">Mes</option></select>
        </label>
        <fieldset className="col-span-2 text-xs text-muted-foreground sm:col-span-1">
          <legend>Facturas vencidas de distribuidores: se cobra</legend>
          <div className="mt-1 grid grid-cols-2 gap-2">
            <select name="pct" defaultValue={pct} aria-label="Porcentaje que se cobra" className={caja}>{[0, 25, 50, 75, 100].map((x) => <option key={x} value={x}>{x} %</option>)}</select>
            <select name="dias" defaultValue={dias} aria-label="En cuántos días" className={caja}>{[7, 15, 30, 60, 90].map((x) => <option key={x} value={x}>en {x} días</option>)}</select>
          </div>
        </fieldset>
        <button className={`${BOTON.borde} col-span-2 sm:col-span-1`}>Ver</button>
      </form>

      {primerNegativo && (
        <div className="mb-4 rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          <strong>Atención:</strong> con estos supuestos el saldo queda negativo a partir de la {nombrePeriodo(primerNegativo.inicio)} ({pesos(primerNegativo.saldo_final)}).
          El punto más bajo es {pesos(minimo!.saldo_final)} en la {nombrePeriodo(minimo!.inicio)}.
        </div>
      )}

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Kpi etiqueta="Disponible hoy" valor={pesos(disponible)}
          detalle={!activas.length ? 'Cargá tus cajas y bancos abajo' : desactualizado ? `Hay saldos viejos (${fecha(masVieja)}): actualizalos` : `Saldos al ${fecha(masVieja)}`}
          tono={desactualizado ? 'alerta' : 'neutro'} />
        <Kpi etiqueta={`Ingresos a ${meses} meses`} valor={pesos(totIng)} tono="ok" orden={1} />
        <Kpi etiqueta={`Egresos a ${meses} meses`} valor={pesos(totEgr)} orden={2} />
        <Kpi etiqueta={`Saldo al ${fecha(hasta)}`} valor={pesos(saldo)} tono={saldo < 0 ? 'peligro' : 'neutro'} orden={3} />
        <Kpi etiqueta="Punto más bajo" valor={pesos(minimo?.saldo_final ?? disponible)} detalle={minimo ? nombrePeriodo(minimo.inicio) : undefined} tono={(minimo?.saldo_final ?? 0) < 0 ? 'peligro' : 'neutro'} orden={4} />
      </div>

      <Panel titulo={`Saldo proyectado al cierre de cada ${porMes ? 'mes' : 'semana'}`} className="mb-6"
        bajada="Barras hacia abajo: saldo negativo. Pasá el mouse o tocá cada barra para ver lo que entra y sale.">
        <Barras
          datos={filas.map((r) => ({
            etiqueta: corto(r.inicio, porMes),
            valor: Math.round(r.saldo_final),
            detalle: `entra ${pesos(r.ingresos)} · sale ${pesos(r.egresos)}${r.saldo_final < 0 ? ' · saldo negativo' : ''}`,
          }))}
          formato={enMiles}
          alto={220}
        />
      </Panel>

      <section className="mb-6">
        <h2 className="mb-2 text-[15px] font-semibold">Por {porMes ? 'mes' : 'semana'}</h2>
        <ListaAdaptable
          vacio={filas.length ? undefined : <Vacio titulo="Sin datos" />}
          tabla={
            <table className="tabla w-full text-sm">
              <thead>
                <tr>
                  <th>{porMes ? 'Mes' : 'Semana del'}</th><th className="num">Saldo inicial</th>
                  {nombreOrigen.map((n) => <th key={n} className="num">{n}</th>)}
                  <th className="num">Neto</th><th className="num">Saldo final</th><th></th>
                </tr>
              </thead>
              <tbody>
                {filas.map((r) => (
                  <tr key={r.inicio} className={sp.ver === r.inicio ? 'bg-accent/40' : ''}>
                    <td>{porMes ? nombrePeriodo(r.inicio) : fecha(r.inicio)}</td>
                    <td className="num text-muted-foreground">{pesos(r.saldo_inicial)}</td>
                    {ORIGENES.map((o, i) => (
                      <td key={o} className={`num ${Number(r[o]) === 0 ? 'text-muted-foreground' : i < 3 ? 'text-success' : ''}`}>{Number(r[o]) === 0 ? '—' : pesos(i < 3 ? r[o] : -r[o])}</td>
                    ))}
                    <td className={`num ${Number(r.neto) < 0 ? 'text-destructive' : ''}`}>{pesos(r.neto)}</td>
                    <td className={`num font-medium ${r.saldo_final < 0 ? 'text-destructive' : ''}`}>{pesos(r.saldo_final)}</td>
                    <td className="text-right">{conMovimiento(r) && <Link href={`/cashflow?${qs}&ver=${r.inicio}`} className="link text-xs">Detalle</Link>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          }
          tarjetas={filas.map((r) => {
            const cuerpo = (
              <>
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{porMes ? nombrePeriodo(r.inicio) : `Semana del ${fecha(r.inicio)}`}</span>
                  <span className="block text-xs text-muted-foreground">Entra <span className="text-success">{pesos(r.ingresos)}</span> · sale {pesos(r.egresos)} · neto <span className={Number(r.neto) < 0 ? 'text-destructive' : ''}>{pesos(r.neto)}</span></span>
                </span>
                <span className="text-right"><span className={`block font-medium tabular-nums ${r.saldo_final < 0 ? 'text-destructive' : ''}`}>{pesos(r.saldo_final)}</span><span className="block text-xs text-muted-foreground">saldo final</span></span>
              </>
            );
            return (
              <li key={r.inicio}>
                {conMovimiento(r)
                  ? <Link href={`/cashflow?${qs}&ver=${r.inicio}`} className={`flex items-center gap-3 px-4 py-3 text-sm hover:bg-accent/50 ${sp.ver === r.inicio ? 'bg-accent/40' : ''}`}>{cuerpo}</Link>
                  : <div className="flex items-center gap-3 px-4 py-3 text-sm">{cuerpo}</div>}
              </li>
            );
          })} />
        <p className="mt-2 text-xs text-muted-foreground">
          Las facturas de distribuidores entran en su vencimiento. Lo entregado o vendido en consignación y todavía sin facturar ({pesos(aFacturar)}, ver <Link href="/cuenta-corriente/a-facturar" className="link">A facturar</Link>) no entra hasta que se facture. Lo ya vencido entra según el supuesto de arriba. Los cheques de terceros entran en su fecha de cobro, incluidos los depositados. Lo que tenemos que pagar y ya venció se cuenta para hoy. No se consideran oportunidades del CRM ni pagos informados sin confirmar.
        </p>
      </section>

      {sp.ver && (
        <Hoja cerrar={volverA} sobre="Cashflow" titulo={`Detalle: ${nombrePeriodo(sp.ver)}`} ancho="lg"
          bajada={(() => { const f = filas.find((r) => r.inicio === sp.ver); return f ? `Entra ${pesos(f.ingresos)} · sale ${pesos(f.egresos)} · saldo final ${pesos(f.saldo_final)}` : undefined; })()}>
          {detalle?.length ? (
            <ul className="divide-y divide-border">
              {((detalle ?? []) as Mov[]).map((m) => (
                <li key={`${m.origen}-${m.ref}`} className="flex items-start gap-3 py-2.5 text-sm">
                  <span className="min-w-0 flex-1">
                    <span className="block">{m.concepto}</span>
                    <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                      <span className="tabular-nums">{fecha(m.fecha)}</span>
                      <Insignia tono={m.importe > 0 ? 'ok' : 'neutro'}>{et(m.origen)}</Insignia>
                      {m.vencido && <span className="text-warning-foreground">vencido</span>}
                    </span>
                  </span>
                  <span className={`font-medium tabular-nums ${m.importe > 0 ? 'text-success' : ''}`}>{m.importe > 0 ? `+${pesos(m.importe)}` : `−${pesos(-m.importe)}`}</span>
                </li>
              ))}
            </ul>
          ) : <Vacio titulo="Sin movimientos en este período" />}
        </Hoja>
      )}

      <div className="grid gap-6 lg:grid-cols-2 print:hidden">
        <Panel titulo="Cajas y bancos" bajada="El saldo se actualiza a mano (por ejemplo, una vez por semana con el extracto). La proyección usa el último saldo cargado de cada cuenta activa.">
          {cuentas?.length ? (
            <ul className="divide-y divide-border">
              {cuentas.map((c) => (
                <li key={c.cuenta_id} className={`grid gap-2 py-3 text-sm sm:grid-cols-[1fr_auto] sm:items-center ${c.activa ? '' : 'text-muted-foreground'}`}>
                  <span className="flex items-start justify-between gap-3">
                    <span className="min-w-0"><span className="block font-medium">{c.nombre}</span>
                      <span className="block text-xs text-muted-foreground">{et(c.tipo)}{!c.activa && ' · inactiva'} · al <span className={c.fecha && c.fecha < sumarDias(h, -7) ? 'text-warning-foreground' : ''}>{fecha(c.fecha)}</span></span></span>
                    <span className="font-medium tabular-nums">{pesos(c.saldo)}</span>
                  </span>
                  <form action={registrarSaldoFondos} className="flex gap-2">
                    <input type="hidden" name="cuenta_id" value={c.cuenta_id} />
                    <input type="hidden" name="volver" value={volverA} />
                    <input type="number" name="saldo" step="0.01" required inputMode="decimal" className={`${caja} sm:w-36`} aria-label={`Saldo de ${c.nombre} hoy`} placeholder="Saldo hoy" />
                    <EnviarSvi variante="borde">Guardar</EnviarSvi>
                  </form>
                </li>
              ))}
            </ul>
          ) : (
            <Vacio titulo="Sin cuentas" texto="Cargá tus cuentas para que la proyección arranque del saldo real." />
          )}
          <form action={guardarCuentaFondos} className="mt-4 grid gap-3 border-t border-border pt-4 sm:grid-cols-2">
            <input type="hidden" name="volver" value={volverA} />
            <Campo etiqueta="Nueva cuenta"><input name="nombre" required className={caja} placeholder="Banco Galicia cta. cte." /></Campo>
            <Campo etiqueta="Tipo">
              <select name="tipo" className={caja}>{['banco', 'caja', 'billetera', 'inversion', 'otro'].map((t) => <option key={t} value={t}>{et(t)}</option>)}</select>
            </Campo>
            <Campo etiqueta="Saldo hoy"><input type="number" name="saldo" step="0.01" inputMode="decimal" className={caja} /></Campo>
            <div className="self-end"><EnviarSvi variante="borde">Agregar cuenta</EnviarSvi></div>
          </form>
        </Panel>

        <Panel titulo="Otros ingresos previstos">
          {ingresos?.length ? (
            <ul className="divide-y divide-border">
              {ingresos.map((i) => (
                <li key={i.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3 text-sm">
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">{i.concepto}</span>
                    <span className="block text-xs text-muted-foreground"><span className={i.fecha < h ? 'text-warning-foreground' : ''}>{fecha(i.fecha)}</span> · {et(i.categoria)}{i.notas && ` · ${i.notas}`}</span>
                  </span>
                  <span className="font-medium tabular-nums">{pesos(i.importe)}</span>
                  <span className="flex w-full justify-end gap-2 sm:w-auto">
                    <form action={marcarIngresoPrevisto}>
                      <input type="hidden" name="id" value={i.id} />
                      <input type="hidden" name="volver" value={volverA} />
                      <EnviarSvi variante="borde">Cobrado</EnviarSvi>
                    </form>
                    <form action={marcarIngresoPrevisto}>
                      <input type="hidden" name="id" value={i.id} />
                      <input type="hidden" name="accion" value="borrar" />
                      <input type="hidden" name="volver" value={volverA} />
                      <Enviar variante="peligro" confirmar={`¿Borrar "${i.concepto}"?`}>Borrar</Enviar>
                    </form>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <Vacio titulo="Sin otros ingresos previstos" />
          )}
          <form action={guardarIngresoPrevisto} className="mt-4 grid gap-3 border-t border-border pt-4 sm:grid-cols-2">
            <input type="hidden" name="volver" value={volverA} />
            <Campo etiqueta="Concepto *"><input name="concepto" required className={caja} placeholder="Préstamo, venta directa, aporte…" /></Campo>
            <Campo etiqueta="Categoría">
              <select name="categoria" className={caja}>{['venta', 'prestamo', 'aporte', 'reintegro', 'otro'].map((c) => <option key={c} value={c}>{et(c)}</option>)}</select>
            </Campo>
            <Campo etiqueta="Importe *"><input type="number" name="importe" step="0.01" min={0.01} required inputMode="decimal" className={caja} /></Campo>
            <Campo etiqueta="Fecha *"><input type="date" name="fecha" required className={caja} /></Campo>
            <div><EnviarSvi variante="borde">Agregar</EnviarSvi></div>
          </form>
          <p className="mt-2 text-xs text-muted-foreground">Lo que vamos a pagar se carga en <Link href="/pagos" className="link">Pagos y pendientes</Link> o como factura en cada proveedor.</p>
        </Panel>
      </div>
    </div>
  );
}
