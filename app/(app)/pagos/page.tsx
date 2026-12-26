import Link from 'next/link';
import { Plus } from 'lucide-react';
import { consultaPagosEmitidos, consultaPendientes } from '@/lib/consultas/administracion';
import { sesionInterna } from '@/lib/auth';
import { resumenPendientesPago } from '@/lib/resumenes';
import { CATEGORIAS_PAGO, FRECUENCIAS, et, fecha, hoy, pesos } from '@/lib/format';
import { Aviso } from '@/components/ui';
import { Enviar, ExportarCSV } from '@/components/client';
import { BOTON, Encabezado, Panel, Vacio } from '@/components/svi/pagina';
import { Kpi } from '@/components/svi/kpi';
import { Insignia } from '@/components/svi/insignias';
import { tonoEstado } from '@/components/svi/tonos';
import { EnviarSvi } from '@/components/svi/enviar';
import { Campo, Hoja } from '@/components/svi/hoja';

const caja = 'h-11 w-full rounded-lg border border-border bg-card px-3 text-sm text-foreground md:h-9';
import { anularPendiente, crearPendientes, editarPendiente } from '../acciones';
import { Chip, FilaTarjeta, ListaAdaptable, Paginador } from '@/components/svi/lista';
import { POR_PAGINA, numeroPagina, rangoPagina } from '@/lib/paginacion';
import { traerTodo } from '@/lib/traer-todo';

type SP = { ok?: string; error?: string; v?: string; todos?: string; editar?: string; pagina?: string };

export default async function Pagos({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const vista = sp.v === 'pagos' ? 'pagos' : 'pendientes';
  const todos = sp.todos === '1';
  const { supabase } = await sesionInterna();

  // De a 50 por página (solo la lista que se ve); los totales salen de la base.
  const pagina = numeroPagina(sp.pagina);
  const rango = rangoPagina(pagina);
  const vacio = Promise.resolve({ data: [], count: 0 });
  const [{ data: pendientes, count: totalPend }, rp, { data: pagos, count: totalPagos }, sinAplicar, { data: editar }] = await Promise.all([
    vista === 'pendientes' ? consultaPendientes(supabase, todos, { count: 'exact' }).range(...rango) : vacio,
    resumenPendientesPago(supabase, hoy()),
    vista === 'pagos' ? consultaPagosEmitidos(supabase, { count: 'exact' }).range(...rango) : vacio,
    // pagos sin proveedor con algo sin aplicar: todos, no solo los de la página
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    traerTodo<any>(() => consultaPagosEmitidos(supabase).is('proveedor_id', null).gt('sin_aplicar', 0)),
    sp.editar ? supabase.from('pendientes_pago').select('*').eq('id', sp.editar).maybeSingle() : Promise.resolve({ data: null }),
  ]);

  const { vencido, proximos_30: proximos, total } = rp;
  const enlace = (n: number) => `/pagos?${new URLSearchParams({ ...(vista === 'pagos' ? { v: 'pagos' } : {}), ...(todos ? { todos: '1' } : {}), ...(n > 1 ? { pagina: String(n) } : {}) })}`;

  const volverA = todos ? '/pagos?todos=1' : '/pagos';
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  type Fila = any;
  const accionesPendiente = (p: Fila) => (
    <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1">
      {Number(p.saldo) > 0 && <Link href={`/pagos/nuevo?pendiente=${p.id}`} className="link text-xs">Pagar</Link>}
      <Link href={`/pagos?editar=${p.id}${todos ? '&todos=1' : ''}`} className="link text-xs">Editar</Link>
      <form action={anularPendiente} className="inline">
        <input type="hidden" name="id" value={p.id} />
        <input type="hidden" name="volver" value={volverA} />
        {p.anulado ? (
          <><input type="hidden" name="anular" value="no" /><button className="link min-h-[44px] text-xs md:min-h-0">Reactivar</button></>
        ) : (
          <button className="min-h-[44px] text-xs text-destructive hover:underline md:min-h-0" disabled={Number(p.saldo) <= 0}>Anular</button>
        )}
      </form>
      {!p.anulado && p.serie_id && p.cuotas && p.cuota < p.cuotas && Number(p.pagado) === 0 && (
        <form action={anularPendiente} className="inline">
          <input type="hidden" name="serie" value={p.serie_id} />
          <input type="hidden" name="desde" value={p.vencimiento} />
          <input type="hidden" name="volver" value="/pagos" />
          <Enviar variante="secundario" confirmar={`¿Anular esta cuota y las siguientes de "${p.concepto}"?`}>y siguientes</Enviar>
        </form>
      )}
    </div>
  );
  const totalSinAplicar = sinAplicar.reduce((s, p) => s + Number(p.sin_aplicar), 0);

  return (
    <div className="font-svi">
      <Encabezado sobre="Administración · Finanzas"
        titulo="Pagos y pendientes"
        bajada="Lo que tenemos que pagar sin factura (sueldos, impuestos, alquiler…) y los pagos que hacemos, aplicados a facturas, pendientes o gastos"
        acciones={
          <>
            <Link href="/cheques" className={BOTON.borde}>Cheques</Link>
            <Link href="/pagos/nuevo" className={BOTON.primario}><Plus className="h-4 w-4" aria-hidden />Registrar pago</Link>
          </>
        }
      />
      <Aviso sp={sp} />
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi etiqueta="Pendientes vencidos" valor={pesos(vencido)} tono={vencido > 0 ? 'peligro' : 'ok'} />
        <Kpi etiqueta="Vencen en 30 días" valor={pesos(proximos)} orden={1} />
        <Kpi etiqueta="Total pendiente" valor={pesos(total)} detalle={`${rp.cantidad} vencimientos`} orden={2} />
        <Kpi etiqueta="Pagos sin aplicar" valor={pesos(totalSinAplicar)}
          detalle={sinAplicar.length ? `${sinAplicar.length} pagos: indicá a qué corresponden` : 'Todo aplicado'}
          tono={sinAplicar.length ? 'alerta' : 'ok'} href="/pagos?v=pagos" orden={3} />
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-1.5 print:hidden">
        <Chip href="/pagos" activo={vista === 'pendientes' && !todos}>Pendientes de pago</Chip>
        <Chip href="/pagos?todos=1" activo={vista === 'pendientes' && todos}>Todos los pendientes</Chip>
        <Chip href="/pagos?v=pagos" activo={vista === 'pagos'}>Pagos emitidos</Chip>
        <span className="ml-auto flex items-center gap-3 text-xs text-muted-foreground">
          {vista === 'pendientes' ? `${totalPend ?? 0} pendientes` : `${totalPagos ?? 0} pagos`}
          {vista === 'pendientes'
            ? <ExportarCSV nombre="pendientes-de-pago" exportar={{ clave: 'pendientes', filtros: { todos: todos ? '1' : undefined } }} />
            : <ExportarCSV nombre="pagos-emitidos" exportar={{ clave: 'pagos-emitidos' }} />}
        </span>
      </div>

      {vista === 'pendientes' ? (
        <>
          <ListaAdaptable
            vacio={pendientes?.length ? undefined : <Vacio titulo={todos ? 'Sin pendientes cargados' : 'Nada pendiente de pago'} texto={todos ? 'Todavía no cargaste pendientes.' : 'No hay nada pendiente de pago.'} />}
            tabla={
              <table className="tabla w-full text-sm">
                <thead><tr><th>Vence</th><th>Concepto</th><th>Categoría</th><th className="num">Importe</th><th className="num">Pagado</th><th className="num">Saldo</th><th>Estado</th><th></th></tr></thead>
                <tbody>
                  {pendientes?.map((p: Fila) => (
                    <tr key={p.id}>
                      <td className={`tabular-nums ${p.estado === 'vencido' ? 'text-destructive' : ''}`}>{fecha(p.vencimiento)}{p.dias_vencido ? <div className="text-xs">hace {p.dias_vencido} días</div> : null}</td>
                      <td>
                        {p.concepto}{p.cuota && <span className="ml-1 text-xs text-muted-foreground">cuota {p.cuota}/{p.cuotas}</span>}
                        {(p.beneficiario || p.notas) && <div className="max-w-xs truncate text-xs text-muted-foreground">{[p.beneficiario, p.notas].filter(Boolean).join(' · ')}</div>}
                      </td>
                      <td>{et(p.categoria)}</td>
                      <td className="num">{pesos(p.importe)}</td>
                      <td className="num text-success">{Number(p.pagado) > 0 ? pesos(p.pagado) : ''}</td>
                      <td className="num font-medium">{Number(p.saldo) > 0 ? pesos(p.saldo) : ''}</td>
                      <td><Insignia tono={tonoEstado(p.estado)}>{et(p.estado)}</Insignia></td>
                      <td className="whitespace-nowrap text-right print:hidden">{accionesPendiente(p)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            }
            tarjetas={(pendientes ?? []).map((p: Fila) => (
              <li key={p.id} className="space-y-1.5 px-4 py-3 text-sm">
                <div className="flex items-start gap-3">
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">{p.concepto}{p.cuota && <span className="ml-1 text-xs font-normal text-muted-foreground">cuota {p.cuota}/{p.cuotas}</span>}</span>
                    <span className={`block text-xs ${p.estado === 'vencido' ? 'text-destructive' : 'text-muted-foreground'}`}>Vence {fecha(p.vencimiento)}{p.dias_vencido ? ` · hace ${p.dias_vencido} días` : ''} · {et(p.categoria)}</span>
                    {(p.beneficiario || p.notas) && <span className="block truncate text-xs text-muted-foreground">{[p.beneficiario, p.notas].filter(Boolean).join(' · ')}</span>}
                  </span>
                  <span className="text-right">
                    <span className="block font-medium tabular-nums">{pesos(Number(p.saldo) > 0 ? p.saldo : p.importe)}</span>
                    <Insignia tono={tonoEstado(p.estado)}>{et(p.estado)}</Insignia>
                  </span>
                </div>
                <div className="print:hidden">{accionesPendiente(p)}</div>
              </li>
            ))} />
          <Paginador total={totalPend ?? 0} pagina={pagina} porPagina={POR_PAGINA} href={enlace} />
          <p className="mt-2 text-xs text-muted-foreground">Las facturas de proveedores no van acá: se cargan en cada proveedor. Anular deja el saldo en cero (lo ya pagado queda registrado).</p>

          <Panel titulo="Nuevo pendiente de pago" className="mt-6 print:hidden">
            <form action={crearPendientes} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <CamposPendiente />
              <Campo etiqueta="Se repite">
                <select name="frecuencia" className={caja}>{FRECUENCIAS.map((f) => <option key={f} value={f}>{et(f)}</option>)}</select>
              </Campo>
              <Campo etiqueta="Cantidad de vencimientos" ayuda="Cuotas o meses a generar (si se repite). Cada uno se puede editar después.">
                <input type="number" name="cantidad" min={1} max={120} defaultValue={1} inputMode="numeric" className={caja} />
              </Campo>
              <div className="sm:col-span-2 lg:col-span-4"><EnviarSvi>Cargar</EnviarSvi></div>
            </form>
          </Panel>

          {editar && (
            <Hoja cerrar={volverA} sobre="Pendiente de pago" titulo={`Editar: ${editar.concepto}`}
              bajada={editar.cuota ? `Cuota ${editar.cuota}/${editar.cuotas}` : undefined}>
              <form id="editar" action={editarPendiente} className="space-y-4">
                <input type="hidden" name="id" value={editar.id} />
                <input type="hidden" name="volver" value={volverA} />
                <CamposPendiente p={editar} />
                <div className="flex flex-wrap items-center gap-3"><EnviarSvi>Guardar</EnviarSvi><Link href={volverA} className={BOTON.fantasma}>Cancelar</Link></div>
              </form>
            </Hoja>
          )}
        </>
      ) : (
        <>
          <ListaAdaptable
            vacio={pagos?.length ? undefined : <Vacio titulo="Sin pagos" texto="Todavía no hay pagos registrados." />}
            tabla={
              <table className="tabla w-full text-sm">
                <thead><tr><th>Fecha</th><th>A quién</th><th>Medio</th><th className="num">Importe</th><th className="num">Aplicado</th><th className="num">Sin aplicar</th><th></th></tr></thead>
                <tbody>
                  {pagos?.map((p: Fila) => (
                    <tr key={p.id}>
                      <td className="tabular-nums">{fecha(p.fecha)}</td>
                      <td>
                        {p.proveedor_id ? <Link href={`/proveedores/${p.proveedor_id}`} className="link">{p.destinatario}</Link> : p.destinatario}
                        {p.notas && <div className="max-w-xs truncate text-xs text-muted-foreground">{p.notas}</div>}
                      </td>
                      <td>
                        {et(p.medio)}{p.cheques_terceros && <Insignia className="ml-1">de terceros</Insignia>}
                        <div className="text-xs text-muted-foreground">{[p.numero, p.fecha_acreditacion && `vence ${fecha(p.fecha_acreditacion)}`].filter(Boolean).join(' · ')}</div>
                      </td>
                      <td className="num">{pesos(p.importe)}</td>
                      <td className="num text-success">{Number(p.aplicado) > 0 ? pesos(p.aplicado) : ''}</td>
                      <td className="num">
                        {Number(p.sin_aplicar) > 0 && (p.proveedor_id ? <span className="text-muted-foreground">{pesos(p.sin_aplicar)}<div className="text-xs">a cuenta</div></span> : <span className="font-medium text-warning-foreground">{pesos(p.sin_aplicar)}</span>)}
                      </td>
                      <td className="text-right"><Link href={`/pagos/${p.id}`} className="link text-xs">{Number(p.sin_aplicar) > 0 ? 'Aplicar →' : 'Ver →'}</Link></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            }
            tarjetas={(pagos ?? []).map((p: Fila) => (
              <FilaTarjeta key={p.id} href={`/pagos/${p.id}`}
                titulo={p.destinatario}
                detalle={[fecha(p.fecha), et(p.medio), p.numero, p.cheques_terceros && 'de terceros'].filter(Boolean).join(' · ')}
                estado={Number(p.sin_aplicar) > 0 ? <Insignia tono={p.proveedor_id ? 'neutro' : 'alerta'}>{p.proveedor_id ? `${pesos(p.sin_aplicar)} a cuenta` : `${pesos(p.sin_aplicar)} sin aplicar`}</Insignia> : undefined}
                cifra={pesos(p.importe)} />
            ))} />
          <Paginador total={totalPagos ?? 0} pagina={pagina} porPagina={POR_PAGINA} href={enlace} />
          <p className="mt-2 text-xs text-muted-foreground">Lo no aplicado de un pago a un proveedor queda a cuenta y cancela sus facturas por vencimiento. Lo no aplicado de un pago sin proveedor queda pendiente de asignar.</p>
        </>
      )}
    </div>
  );
}

function CamposPendiente({ p }: { p?: Record<string, string | number | null> }) {
  return (
    <>
      <Campo etiqueta="Concepto *"><input name="concepto" required defaultValue={(p?.concepto as string) ?? ''} className={caja} placeholder="Alquiler oficina, F.931, anticipo ganancias…" /></Campo>
      <Campo etiqueta="Categoría">
        <select name="categoria" defaultValue={(p?.categoria as string) ?? 'otro'} className={caja}>{CATEGORIAS_PAGO.map((c) => <option key={c} value={c}>{et(c)}</option>)}</select>
      </Campo>
      <Campo etiqueta="A quién"><input name="beneficiario" defaultValue={(p?.beneficiario as string) ?? ''} className={caja} placeholder="ARCA, inmobiliaria, banco…" /></Campo>
      <Campo etiqueta="Importe *"><input type="number" name="importe" step="0.01" min={0.01} required defaultValue={(p?.importe as number) ?? ''} className={caja} /></Campo>
      <Campo etiqueta={p ? 'Vencimiento *' : 'Vencimiento (el primero) *'}><input type="date" name="vencimiento" required defaultValue={(p?.vencimiento as string) ?? ''} className={caja} /></Campo>
      <Campo etiqueta="Notas"><input name="notas" defaultValue={(p?.notas as string) ?? ''} className={caja} /></Campo>
    </>
  );
}
