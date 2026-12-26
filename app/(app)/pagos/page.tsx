import Link from 'next/link';
import { consultaPagosEmitidos, consultaPendientes } from '@/lib/consultas/administracion';
import { sesionInterna } from '@/lib/auth';
import { resumenPendientesPago } from '@/lib/resumenes';
import { CATEGORIAS_PAGO, FRECUENCIAS, et, fecha, hoy, pesos } from '@/lib/format';
import { Aviso, Badge, BotonLink, Campo, Card, Stat, Tabla, Vacio, PageHeader } from '@/components/ui';
import { Enviar, ExportarCSV } from '@/components/client';
import { anularPendiente, crearPendientes, editarPendiente } from '../acciones';
import { Paginador } from '@/components/svi/lista';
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

  const tab = (v: string, t: string) => (
    <Link href={v === 'pendientes' ? '/pagos' : `/pagos?v=${v}`} className={`rounded-md px-3 py-1.5 text-sm ${vista === v ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted'}`}>{t}</Link>
  );

  return (
    <>
      <PageHeader sobre="Administración · Finanzas"
        titulo="Pagos y pendientes"
        sub="Lo que tenemos que pagar sin factura (sueldos, impuestos, alquiler…) y los pagos que hacemos, aplicados a facturas, pendientes o gastos"
        acciones={
          <>
            <BotonLink href="/cheques" variante="secundario">Cheques</BotonLink>
            <BotonLink href="/pagos/nuevo">Registrar pago</BotonLink>
          </>
        }
      />
      <Aviso sp={sp} />
      <div className="mb-6 grid gap-3 sm:grid-cols-4">
        <Stat label="Pendientes vencidos" valor={pesos(vencido)} tono={vencido > 0 ? 'alerta' : 'ok'} />
        <Stat label="Vencen en 30 días" valor={pesos(proximos)} />
        <Stat label="Total pendiente" valor={pesos(total)} detalle={`${rp.cantidad} vencimientos`} />
        <Stat
          label="Pagos sin aplicar"
          valor={pesos(sinAplicar.reduce((s, p) => s + Number(p.sin_aplicar), 0))}
          detalle={sinAplicar.length ? `${sinAplicar.length} pagos: indicá a qué corresponden` : 'Todo aplicado'}
          tono={sinAplicar.length ? 'alerta' : 'ok'}
          href="/pagos?v=pagos"
        />
      </div>

      <div className="mb-4 flex gap-1 print:hidden">
        {tab('pendientes', 'Pendientes de pago')}
        {tab('pagos', 'Pagos emitidos')}
      </div>

      {vista === 'pendientes' ? (
        <>
          <Card
            titulo={todos ? `Todos los pendientes (${totalPend ?? 0})` : `Pendientes de pago (${totalPend ?? 0})`}
            acciones={
              <div className="flex items-center gap-3">
                <Link href={todos ? '/pagos' : '/pagos?todos=1'} className="link text-xs">{todos ? 'Ver solo los que faltan pagar' : 'Ver todos, incluidos pagados y anulados'}</Link>
                <ExportarCSV
                  nombre="pendientes-de-pago"
                  exportar={{ clave: 'pendientes', filtros: { todos: todos ? '1' : undefined } }}
                />
              </div>
            }
          >
            <Tabla>
              <thead><tr><th>Vence</th><th>Concepto</th><th>Categoría</th><th className="num">Importe</th><th className="num">Pagado</th><th className="num">Saldo</th><th>Estado</th><th></th></tr></thead>
              <tbody>
                {pendientes?.map((p) => (
                  <tr key={p.id}>
                    <td className={p.estado === 'vencido' ? 'text-destructive' : ''}>{fecha(p.vencimiento)}{p.dias_vencido ? <div className="text-xs">hace {p.dias_vencido} días</div> : null}</td>
                    <td>
                      {p.concepto}{p.cuota && <span className="ml-1 text-xs text-muted-foreground">cuota {p.cuota}/{p.cuotas}</span>}
                      {(p.beneficiario || p.notas) && <div className="max-w-xs truncate text-xs text-muted-foreground">{[p.beneficiario, p.notas].filter(Boolean).join(' · ')}</div>}
                    </td>
                    <td>{et(p.categoria)}</td>
                    <td className="num">{pesos(p.importe)}</td>
                    <td className="num text-success">{Number(p.pagado) > 0 ? pesos(p.pagado) : ''}</td>
                    <td className="num font-medium">{Number(p.saldo) > 0 ? pesos(p.saldo) : ''}</td>
                    <td><Badge estado={p.estado}>{et(p.estado)}</Badge></td>
                    <td className="whitespace-nowrap text-right print:hidden">
                      {Number(p.saldo) > 0 && <Link href={`/pagos/nuevo?pendiente=${p.id}`} className="link mr-3 text-xs">Pagar</Link>}
                      <Link href={`/pagos?editar=${p.id}${todos ? '&todos=1' : ''}#editar`} className="link mr-3 text-xs">Editar</Link>
                      <form action={anularPendiente} className="inline">
                        <input type="hidden" name="id" value={p.id} />
                        <input type="hidden" name="volver" value={todos ? '/pagos?todos=1' : '/pagos'} />
                        {p.anulado ? (
                          <><input type="hidden" name="anular" value="no" /><button className="link text-xs">Reactivar</button></>
                        ) : (
                          <button className="text-xs text-destructive hover:underline" disabled={Number(p.saldo) <= 0}>Anular</button>
                        )}
                      </form>
                      {!p.anulado && p.serie_id && p.cuotas && p.cuota < p.cuotas && Number(p.pagado) === 0 && (
                        <form action={anularPendiente} className="ml-2 inline">
                          <input type="hidden" name="serie" value={p.serie_id} />
                          <input type="hidden" name="desde" value={p.vencimiento} />
                          <input type="hidden" name="volver" value="/pagos" />
                          <Enviar variante="secundario" confirmar={`¿Anular esta cuota y las siguientes de "${p.concepto}"?`}>y siguientes</Enviar>
                        </form>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </Tabla>
            {!pendientes?.length && <Vacio>{todos ? 'Todavía no cargaste pendientes.' : 'No hay nada pendiente de pago.'}</Vacio>}
            <Paginador total={totalPend ?? 0} pagina={pagina} porPagina={POR_PAGINA} href={enlace} />
            <p className="mt-2 text-xs text-muted-foreground">Las facturas de proveedores no van acá: se cargan en cada proveedor. Anular deja el saldo en cero (lo ya pagado queda registrado).</p>
          </Card>

          <div className="mt-6 grid gap-6 lg:grid-cols-2 print:hidden">
            {editar ? (
              <Card titulo={`Editar: ${editar.concepto}${editar.cuota ? ` (cuota ${editar.cuota}/${editar.cuotas})` : ''}`}>
                <form id="editar" action={editarPendiente} className="grid gap-3 sm:grid-cols-2">
                  <input type="hidden" name="id" value={editar.id} />
                  <input type="hidden" name="volver" value={todos ? '/pagos?todos=1' : '/pagos'} />
                  <CamposPendiente p={editar} />
                  <div className="flex gap-3"><Enviar>Guardar</Enviar><Link href="/pagos" className="link self-center text-sm">Cancelar</Link></div>
                </form>
              </Card>
            ) : null}
            <Card titulo="Nuevo pendiente de pago">
              <form action={crearPendientes} className="grid gap-3 sm:grid-cols-2">
                <CamposPendiente />
                <Campo label="Se repite">
                  <select name="frecuencia" className="input w-full">{FRECUENCIAS.map((f) => <option key={f} value={f}>{et(f)}</option>)}</select>
                </Campo>
                <Campo label="Cantidad de vencimientos" ayuda="Cuotas o meses a generar (si se repite). Cada uno se puede editar después.">
                  <input type="number" name="cantidad" min={1} max={120} defaultValue={1} className="input w-full" />
                </Campo>
                <div><Enviar>Cargar</Enviar></div>
              </form>
            </Card>
          </div>
        </>
      ) : (
        <Card
          titulo={`Pagos emitidos (${totalPagos ?? 0})`}
          acciones={
            <ExportarCSV
              nombre="pagos-emitidos"
              exportar={{ clave: 'pagos-emitidos' }}
            />
          }
        >
          <Tabla>
            <thead><tr><th>Fecha</th><th>A quién</th><th>Medio</th><th className="num">Importe</th><th className="num">Aplicado</th><th className="num">Sin aplicar</th><th></th></tr></thead>
            <tbody>
              {pagos?.map((p) => (
                <tr key={p.id}>
                  <td>{fecha(p.fecha)}</td>
                  <td>
                    {p.proveedor_id ? <Link href={`/proveedores/${p.proveedor_id}`} className="link">{p.destinatario}</Link> : p.destinatario}
                    {p.notas && <div className="max-w-xs truncate text-xs text-muted-foreground">{p.notas}</div>}
                  </td>
                  <td>
                    {et(p.medio)}{p.cheques_terceros && <span className="ml-1"><Badge>de terceros</Badge></span>}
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
          </Tabla>
          {!pagos?.length && <Vacio>Todavía no hay pagos registrados.</Vacio>}
          <Paginador total={totalPagos ?? 0} pagina={pagina} porPagina={POR_PAGINA} href={enlace} />
          <p className="mt-2 text-xs text-muted-foreground">Lo no aplicado de un pago a un proveedor queda a cuenta y cancela sus facturas por vencimiento. Lo no aplicado de un pago sin proveedor queda pendiente de asignar.</p>
        </Card>
      )}
    </>
  );
}

function CamposPendiente({ p }: { p?: Record<string, string | number | null> }) {
  return (
    <>
      <Campo label="Concepto *"><input name="concepto" required defaultValue={(p?.concepto as string) ?? ''} className="input w-full" placeholder="Alquiler oficina, F.931, anticipo ganancias…" /></Campo>
      <Campo label="Categoría">
        <select name="categoria" defaultValue={(p?.categoria as string) ?? 'otro'} className="input w-full">{CATEGORIAS_PAGO.map((c) => <option key={c} value={c}>{et(c)}</option>)}</select>
      </Campo>
      <Campo label="A quién"><input name="beneficiario" defaultValue={(p?.beneficiario as string) ?? ''} className="input w-full" placeholder="ARCA, inmobiliaria, banco…" /></Campo>
      <Campo label="Importe *"><input type="number" name="importe" step="0.01" min={0.01} required defaultValue={(p?.importe as number) ?? ''} className="input w-full" /></Campo>
      <Campo label={p ? 'Vencimiento *' : 'Vencimiento (el primero) *'}><input type="date" name="vencimiento" required defaultValue={(p?.vencimiento as string) ?? ''} className="input w-full" /></Campo>
      <Campo label="Notas"><input name="notas" defaultValue={(p?.notas as string) ?? ''} className="input w-full" /></Campo>
    </>
  );
}
