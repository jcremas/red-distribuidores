import Link from 'next/link';
import { traerTodo } from '@/lib/traer-todo';
import { resumenAFacturar } from '@/lib/resumenes';
import { sesionInterna } from '@/lib/auth';
import { et, fecha, hoy, nf, pesos } from '@/lib/format';
import { Aviso, Badge, Campo, Card, Filtros, Stat, Tabla, Vacio, PageHeader } from '@/components/ui';
import { Enviar, ExportarCSV } from '@/components/client';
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

  return (
    <>
      <PageHeader sobre="Administración · Finanzas"
        titulo="Cashflow"
        sub="Proyección de caja: lo disponible hoy, lo que vamos a cobrar y lo que vamos a pagar"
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

      <Filtros>
        <Campo label="Horizonte">
          <select name="h" defaultValue={meses} className="input">{[3, 6, 12].map((m) => <option key={m} value={m}>{m} meses</option>)}</select>
        </Campo>
        <Campo label="Ver por">
          <select name="p" defaultValue={porMes ? 'mes' : 'semana'} className="input"><option value="semana">Semana</option><option value="mes">Mes</option></select>
        </Campo>
        <Campo label="Facturas vencidas de distribuidores: se cobra" ayuda="Supuesto sobre lo que ya está vencido">
          <div className="flex gap-2">
            <select name="pct" defaultValue={pct} className="input">{[0, 25, 50, 75, 100].map((x) => <option key={x} value={x}>{x} %</option>)}</select>
            <select name="dias" defaultValue={dias} className="input">{[7, 15, 30, 60, 90].map((x) => <option key={x} value={x}>en {x} días</option>)}</select>
          </div>
        </Campo>
        <button className="btn-sec">Ver</button>
      </Filtros>

      {primerNegativo && (
        <div className="mb-4 rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          <strong>Atención:</strong> con estos supuestos el saldo queda negativo a partir de la {nombrePeriodo(primerNegativo.inicio)} ({pesos(primerNegativo.saldo_final)}).
          El punto más bajo es {pesos(minimo!.saldo_final)} en la {nombrePeriodo(minimo!.inicio)}.
        </div>
      )}

      <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Stat
          label="Disponible hoy"
          valor={pesos(disponible)}
          detalle={!activas.length ? 'Cargá tus cajas y bancos abajo' : desactualizado ? `Hay saldos viejos (${fecha(masVieja)}): actualizalos` : `Saldos al ${fecha(masVieja)}`}
          tono={desactualizado ? 'alerta' : 'neutro'}
        />
        <Stat label={`Ingresos a ${meses} meses`} valor={pesos(totIng)} tono="ok" />
        <Stat label={`Egresos a ${meses} meses`} valor={pesos(totEgr)} />
        <Stat label={`Saldo al ${fecha(hasta)}`} valor={pesos(saldo)} tono={saldo < 0 ? 'alerta' : 'neutro'} />
        <Stat label="Punto más bajo" valor={pesos(minimo?.saldo_final ?? disponible)} detalle={minimo ? nombrePeriodo(minimo.inicio) : undefined} tono={(minimo?.saldo_final ?? 0) < 0 ? 'alerta' : 'neutro'} />
      </div>

      <Card titulo={`Saldo proyectado al cierre de cada ${porMes ? 'mes' : 'semana'}`} className="mb-6">
        <Barras
          datos={filas.map((r) => ({
            etiqueta: corto(r.inicio, porMes),
            valor: Math.round(r.saldo_final),
            detalle: `entra ${pesos(r.ingresos)} · sale ${pesos(r.egresos)}${r.saldo_final < 0 ? ' · saldo negativo' : ''}`,
          }))}
          formato={enMiles}
          alto={220}
        />
        <p className="mt-1 text-xs text-muted-foreground">Barras hacia abajo: saldo negativo. Pasá el mouse sobre cada barra para ver lo que entra y sale. El detalle está en la tabla.</p>
      </Card>

      <Card titulo={`Por ${porMes ? 'mes' : 'semana'}`} className="mb-6">
        <Tabla>
          <thead>
            <tr>
              <th>{porMes ? 'Mes' : 'Semana del'}</th><th className="num">Saldo inicial</th>
              <th className="num">Cobro facturas</th><th className="num">Cheques terceros</th><th className="num">Otros ingresos</th>
              <th className="num">Proveedores</th><th className="num">Pendientes</th><th className="num">Cheques propios</th>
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
                <td className="text-right">{(Number(r.ingresos) > 0 || Number(r.egresos) > 0) && <Link href={`/cashflow?${qs}&ver=${r.inicio}#detalle`} className="link text-xs">Detalle</Link>}</td>
              </tr>
            ))}
          </tbody>
        </Tabla>
        {!filas.length && <Vacio>Sin datos.</Vacio>}
        <p className="mt-2 text-xs text-muted-foreground">
          Las facturas de distribuidores entran en su vencimiento. Lo entregado o vendido en consignación y todavía sin facturar ({pesos(aFacturar)}, ver <Link href="/cuenta-corriente/a-facturar" className="link">A facturar</Link>) no entra hasta que se facture. Lo ya vencido entra según el supuesto de arriba. Los cheques de terceros entran en su fecha de cobro, incluidos los depositados. Lo que tenemos que pagar y ya venció se cuenta para hoy. No se consideran oportunidades del CRM ni pagos informados sin confirmar.
        </p>
      </Card>

      {sp.ver && (
        <Card titulo={`Detalle: ${nombrePeriodo(sp.ver)}`} className="mb-6" acciones={<Link href={`/cashflow?${qs}`} className="link text-xs">Cerrar</Link>}>
          <div id="detalle" />
          <Tabla>
            <thead><tr><th>Fecha</th><th>Origen</th><th>Concepto</th><th className="num">Entra</th><th className="num">Sale</th></tr></thead>
            <tbody>
              {((detalle ?? []) as Mov[]).map((m) => (
                <tr key={`${m.origen}-${m.ref}`}>
                  <td>{fecha(m.fecha)}</td>
                  <td><Badge tono={m.importe > 0 ? 'verde' : 'gris'}>{et(m.origen)}</Badge>{m.vencido && <div className="text-xs text-warning-foreground">vencido</div>}</td>
                  <td>{m.concepto}</td>
                  <td className="num text-success">{m.importe > 0 ? pesos(m.importe) : ''}</td>
                  <td className="num">{m.importe < 0 ? pesos(-m.importe) : ''}</td>
                </tr>
              ))}
            </tbody>
          </Tabla>
          {!detalle?.length && <Vacio>Sin movimientos en este período.</Vacio>}
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-2 print:hidden">
        <Card titulo="Cajas y bancos">
          {cuentas?.length ? (
            <Tabla>
              <thead><tr><th>Cuenta</th><th className="num">Saldo</th><th>Al</th><th>Actualizar saldo</th></tr></thead>
              <tbody>
                {cuentas.map((c) => (
                  <tr key={c.cuenta_id} className={c.activa ? '' : 'text-muted-foreground'}>
                    <td>{c.nombre}<div className="text-xs text-muted-foreground">{et(c.tipo)}{!c.activa && ' · inactiva'}</div></td>
                    <td className="num font-medium">{pesos(c.saldo)}</td>
                    <td className={c.fecha && c.fecha < sumarDias(h, -7) ? 'text-warning-foreground' : ''}>{fecha(c.fecha)}</td>
                    <td>
                      <form action={registrarSaldoFondos} className="flex gap-2">
                        <input type="hidden" name="cuenta_id" value={c.cuenta_id} />
                        <input type="hidden" name="volver" value={`/cashflow?${qs}`} />
                        <input type="number" name="saldo" step="0.01" required className="input w-32" aria-label={`Saldo de ${c.nombre} hoy`} placeholder="Saldo hoy" />
                        <Enviar variante="secundario">Guardar</Enviar>
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </Tabla>
          ) : (
            <Vacio>Cargá tus cuentas para que la proyección arranque del saldo real.</Vacio>
          )}
          <form action={guardarCuentaFondos} className="mt-4 grid gap-3 border-t border-border pt-4 sm:grid-cols-4">
            <input type="hidden" name="volver" value={`/cashflow?${qs}`} />
            <Campo label="Nueva cuenta" className="sm:col-span-2"><input name="nombre" required className="input w-full" placeholder="Banco Galicia cta. cte." /></Campo>
            <Campo label="Tipo">
              <select name="tipo" className="input w-full">{['banco', 'caja', 'billetera', 'inversion', 'otro'].map((t) => <option key={t} value={t}>{et(t)}</option>)}</select>
            </Campo>
            <Campo label="Saldo hoy"><input type="number" name="saldo" step="0.01" className="input w-full" /></Campo>
            <div><Enviar variante="secundario">Agregar cuenta</Enviar></div>
          </form>
          <p className="mt-2 text-xs text-muted-foreground">El saldo se actualiza a mano (por ejemplo, una vez por semana con el extracto). La proyección usa el último saldo cargado de cada cuenta activa.</p>
        </Card>

        <Card titulo="Otros ingresos previstos">
          {ingresos?.length ? (
            <Tabla>
              <thead><tr><th>Fecha</th><th>Concepto</th><th className="num">Importe</th><th></th></tr></thead>
              <tbody>
                {ingresos.map((i) => (
                  <tr key={i.id}>
                    <td className={i.fecha < h ? 'text-warning-foreground' : ''}>{fecha(i.fecha)}</td>
                    <td>{i.concepto}<div className="text-xs text-muted-foreground">{et(i.categoria)}{i.notas && ` · ${i.notas}`}</div></td>
                    <td className="num">{pesos(i.importe)}</td>
                    <td className="whitespace-nowrap text-right">
                      <form action={marcarIngresoPrevisto} className="inline">
                        <input type="hidden" name="id" value={i.id} />
                        <input type="hidden" name="volver" value={`/cashflow?${qs}`} />
                        <Enviar variante="secundario">Cobrado</Enviar>
                      </form>
                      <form action={marcarIngresoPrevisto} className="ml-2 inline">
                        <input type="hidden" name="id" value={i.id} />
                        <input type="hidden" name="accion" value="borrar" />
                        <input type="hidden" name="volver" value={`/cashflow?${qs}`} />
                        <Enviar variante="peligro" confirmar={`¿Borrar "${i.concepto}"?`}>Borrar</Enviar>
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </Tabla>
          ) : (
            <Vacio>Sin otros ingresos previstos.</Vacio>
          )}
          <form action={guardarIngresoPrevisto} className="mt-4 grid gap-3 border-t border-border pt-4 sm:grid-cols-2">
            <input type="hidden" name="volver" value={`/cashflow?${qs}`} />
            <Campo label="Concepto *"><input name="concepto" required className="input w-full" placeholder="Préstamo, venta directa, aporte…" /></Campo>
            <Campo label="Categoría">
              <select name="categoria" className="input w-full">{['venta', 'prestamo', 'aporte', 'reintegro', 'otro'].map((c) => <option key={c} value={c}>{et(c)}</option>)}</select>
            </Campo>
            <Campo label="Importe *"><input type="number" name="importe" step="0.01" min={0.01} required className="input w-full" /></Campo>
            <Campo label="Fecha *"><input type="date" name="fecha" required className="input w-full" /></Campo>
            <div><Enviar variante="secundario">Agregar</Enviar></div>
          </form>
          <p className="mt-2 text-xs text-muted-foreground">Lo que vamos a pagar se carga en <Link href="/pagos" className="link">Pagos y pendientes</Link> o como factura en cada proveedor.</p>
        </Card>
      </div>
    </>
  );
}
