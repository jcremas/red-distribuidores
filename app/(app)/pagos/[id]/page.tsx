import Link from 'next/link';
import { traerTodo } from '@/lib/traer-todo';
import { notFound } from 'next/navigation';
import { sesionInterna } from '@/lib/auth';
import { CATEGORIAS_PAGO, et, fecha, hoy, pesos } from '@/lib/format';
import { Aviso, Vacio } from '@/components/ui';
import { Enviar } from '@/components/client';
import { aplicarPago, quitarAplicacion } from '../../acciones';
import { Encabezado, Panel } from '@/components/svi/pagina';
import { Kpi } from '@/components/svi/kpi';
import { tonoEstado } from '@/components/svi/tonos';
import { Insignia } from '@/components/svi/insignias';
import { TablaApilada } from '@/components/svi/tabla-apilada';
import { Campo } from '@/components/svi/hoja';

export default async function Pago({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ok?: string; error?: string; pendiente?: string; factura?: string }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const { supabase } = await sesionInterna();
  const { data: p } = await supabase.from('v_pagos_emitidos').select('*').eq('id', id).maybeSingle();
  if (!p) notFound();

  // Todas las facturas y pendientes a los que se puede aplicar (antes se cortaba en 300)
  const armarFac = () => {
    const q = supabase.from('v_facturas_proveedores').select('*').eq('tipo', 'factura').order('vencimiento').order('id');
    return p.proveedor_id ? q.eq('proveedor_id', p.proveedor_id) : q.gt('pendiente', 0);
  };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const qFac = traerTodo<any>(armarFac).then((data) => ({ data }));
  const [{ data: apps }, { data: cheques }, { data: facturasRaw }, { data: pendientes }, { data: proveedores }] = await Promise.all([
    supabase.from('v_aplicaciones_pago').select('*').eq('pago_id', id).order('created_at'),
    supabase.from('v_cheques').select('*').eq('pago_emitido_id', id).order('fecha_pago'),
    qFac,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    p.proveedor_id ? Promise.resolve({ data: [] }) : traerTodo<any>(() => supabase.from('v_pendientes_pago').select('*').gt('saldo', 0).order('vencimiento').order('id')).then((data) => ({ data })),
    p.proveedor_id ? Promise.resolve({ data: [] }) : supabase.from('proveedores').select('id,razon_social').eq('activo', true).order('razon_social'),
  ]);
  // A mano solo se puede aplicar lo que la factura no tiene ya aplicado a mano
  const facturas = (facturasRaw ?? [])
    .map((f) => ({ ...f, libre: Number(f.importe) - Number(f.aplicado_manual) }))
    .filter((f) => f.libre > 0);
  const resto = Number(p.sin_aplicar);
  const sugerido = (saldo: number) => String(Math.min(saldo, resto));
  const volverAqui = `/pagos/${id}`;

  return (
    <>
      <Encabezado sobre="Administración · Finanzas"
        titulo={`Pago a ${p.destinatario}`}
        bajada={
          <>
            <Link href="/pagos?v=pagos" className="link">← Pagos emitidos</Link> · {fecha(p.fecha)} · {et(p.medio)}
            {p.cheques_terceros && ' de terceros (endoso)'}
            {p.numero && ` · ${p.numero}`}
            {p.fecha_acreditacion && ` · vence ${fecha(p.fecha_acreditacion)}`}
            {p.proveedor_id && <> · <Link href={`/proveedores/${p.proveedor_id}`} className="link">Cuenta del proveedor</Link></>}
          </>
        }
      />
      <Aviso sp={sp} />
      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        <Kpi etiqueta="Importe" valor={pesos(p.importe)} detalle={p.notas ?? undefined} />
        <Kpi etiqueta="Aplicado" valor={pesos(p.aplicado)} tono="ok" />
        <Kpi
          etiqueta={p.proveedor_id ? 'A cuenta del proveedor' : 'Sin aplicar'}
          valor={pesos(resto)}
          detalle={p.proveedor_id ? 'Cancela sus facturas por vencimiento' : resto > 0 ? 'Indicá a qué corresponde' : 'Todo aplicado'}
          tono={!p.proveedor_id && resto > 0 ? 'peligro' : 'neutro'}
        />
      </div>

      {!!cheques?.length && (
        <Panel titulo={p.cheques_terceros ? 'Cheques de terceros endosados' : 'Cheque emitido'} className="mb-6">
          <TablaApilada>
            <thead><tr><th>Número</th><th>Banco</th><th>Se cobra</th><th>Origen</th><th className="num">Importe</th><th>Estado</th></tr></thead>
            <tbody>
              {cheques.map((c) => (
                <tr key={c.id}>
                  <td className="text-xs">{c.numero} {c.echeq && <Insignia tono="info">eCheq</Insignia>}</td>
                  <td className="text-xs">{c.banco ?? '—'}</td>
                  <td>{fecha(c.fecha_pago)}</td>
                  <td className="text-xs">{c.tipo === 'propio' ? 'Propio' : c.distribuidor ?? c.librador ?? '—'}</td>
                  <td className="num">{pesos(c.importe)}</td>
                  <td><Insignia tono={tonoEstado(c.estado)}>{et(c.estado)}</Insignia></td>
                </tr>
              ))}
            </tbody>
          </TablaApilada>
        </Panel>
      )}

      <Panel titulo="Aplicado a" className="mb-6">
        <TablaApilada>
          <thead><tr><th>Fecha</th><th>Destino</th><th>Detalle</th><th className="num">Importe</th><th></th></tr></thead>
          <tbody>
            {apps?.map((a) => (
              <tr key={a.id}>
                <td>{fecha(a.fecha)}</td>
                <td><Insignia>{et(a.destino)}</Insignia>{a.categoria_gasto && <span className="ml-1 text-xs text-muted-foreground">{et(a.categoria_gasto)}</span>}</td>
                <td>{a.detalle}</td>
                <td className="num">{pesos(a.importe)}</td>
                <td className="text-right print:hidden">
                  <form action={quitarAplicacion}>
                    <input type="hidden" name="id" value={a.id} />
                    <input type="hidden" name="volver" value={volverAqui} />
                    <Enviar variante="secundario" confirmar="¿Quitar esta aplicación? El importe vuelve a quedar sin aplicar.">Quitar</Enviar>
                  </form>
                </td>
              </tr>
            ))}
          </tbody>
        </TablaApilada>
        {!apps?.length && <Vacio>Todavía no se aplicó a nada.</Vacio>}
      </Panel>

      {resto > 0 && (
        <form action={aplicarPago} className="grid gap-6 print:hidden">
          <input type="hidden" name="pago_id" value={id} />
          <Panel titulo={`Aplicar lo que queda (${pesos(resto)})`}>
            <p className="mb-3 text-sm text-muted-foreground">
              Completá el importe en cada destino. Podés repartirlo entre varios; lo que no apliques {p.proveedor_id ? 'queda a cuenta del proveedor.' : 'queda sin aplicar para después.'}
            </p>
            <h3 className="mb-2 text-sm font-semibold">{p.proveedor_id ? 'Facturas del proveedor' : 'Facturas de proveedores pendientes'}</h3>
            {facturas.length ? (
              <TablaApilada>
                <thead><tr><th>Vence</th>{!p.proveedor_id && <th>Proveedor</th>}<th>Factura</th><th className="num">Importe</th><th className="num">Pendiente</th><th>Estado</th><th className="num">Aplicar</th></tr></thead>
                <tbody>
                  {facturas.map((f) => (
                    <tr key={f.id}>
                      <td className={f.estado === 'vencida' ? 'text-destructive' : ''}>{fecha(f.vencimiento)}</td>
                      {!p.proveedor_id && <td>{f.proveedor}</td>}
                      <td className="text-xs">{f.comprobante}<div className="max-w-xs truncate text-muted-foreground">{f.descripcion}</div></td>
                      <td className="num">{pesos(f.importe)}</td>
                      <td className="num">{pesos(f.pendiente)}{Number(f.aplicado_manual) > 0 && <div className="text-xs text-muted-foreground">{pesos(f.aplicado_manual)} aplicado a mano</div>}</td>
                      <td><Insignia tono={tonoEstado(f.estado)}>{et(f.estado)}</Insignia></td>
                      <td className="num">
                        <input type="number" name={`fac_${f.id}`} step="0.01" min={0} max={Math.min(f.libre, resto)} placeholder={pesos(Math.min(f.libre, resto))}
                          defaultValue={sp.factura === f.id ? sugerido(f.libre) : ''} className="input w-32 text-right" aria-label={`Aplicar a factura ${f.comprobante}`} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </TablaApilada>
            ) : (
              <Vacio>No hay facturas para aplicar.</Vacio>
            )}
            {p.proveedor_id && <p className="mt-2 text-xs text-muted-foreground">Aplicar a mano solo cambia qué facturas se dan por pagadas; el saldo del proveedor ya incluye este pago.</p>}
          </Panel>

          {!p.proveedor_id && (
            <>
              <Panel titulo="Pendientes de pago">
                {pendientes?.length ? (
                  <TablaApilada>
                    <thead><tr><th>Vence</th><th>Concepto</th><th>Categoría</th><th className="num">Saldo</th><th>Estado</th><th className="num">Aplicar</th></tr></thead>
                    <tbody>
                      {pendientes.map((pe) => (
                        <tr key={pe.id}>
                          <td className={pe.estado === 'vencido' ? 'text-destructive' : ''}>{fecha(pe.vencimiento)}</td>
                          <td>{pe.concepto}{pe.cuota && <span className="ml-1 text-xs text-muted-foreground">{pe.cuota}/{pe.cuotas}</span>}{pe.beneficiario && <div className="text-xs text-muted-foreground">{pe.beneficiario}</div>}</td>
                          <td>{et(pe.categoria)}</td>
                          <td className="num">{pesos(pe.saldo)}</td>
                          <td><Insignia tono={tonoEstado(pe.estado)}>{et(pe.estado)}</Insignia></td>
                          <td className="num">
                            <input type="number" name={`pen_${pe.id}`} step="0.01" min={0} max={Math.min(Number(pe.saldo), resto)} placeholder={pesos(Math.min(Number(pe.saldo), resto))}
                              defaultValue={sp.pendiente === pe.id ? sugerido(Number(pe.saldo)) : ''} className="input w-32 text-right" aria-label={`Aplicar a ${pe.concepto}`} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </TablaApilada>
                ) : (
                  <Vacio>No hay pendientes de pago. <Link href="/pagos" className="link">Cargar uno</Link></Vacio>
                )}
              </Panel>
              <div className="grid gap-6 lg:grid-cols-2">
                <Panel titulo="A cuenta de un proveedor (sin factura)">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Campo etiqueta="Proveedor">
                      <select name="cuenta_proveedor" className="input w-full">
                        <option value="">—</option>
                        {proveedores?.map((x) => <option key={x.id} value={x.id}>{x.razon_social}</option>)}
                      </select>
                    </Campo>
                    <Campo etiqueta="Importe"><input type="number" name="cuenta_importe" step="0.01" min={0} max={resto} className="input w-full" /></Campo>
                  </div>
                </Panel>
                <Panel titulo="Gasto sin factura">
                  <div className="grid gap-3 sm:grid-cols-3">
                    <Campo etiqueta="Categoría">
                      <select name="gasto_categoria" className="input w-full">{CATEGORIAS_PAGO.map((c) => <option key={c} value={c}>{et(c)}</option>)}</select>
                    </Campo>
                    <Campo etiqueta="Descripción"><input name="gasto_descripcion" className="input w-full" placeholder="Viáticos, propinas, flete…" /></Campo>
                    <Campo etiqueta="Importe"><input type="number" name="gasto_importe" step="0.01" min={0} max={resto} className="input w-full" /></Campo>
                  </div>
                </Panel>
              </div>
            </>
          )}
          <div className="flex items-end gap-4">
            <Campo etiqueta="Fecha de la aplicación"><input type="date" name="fecha" defaultValue={hoy()} className="input" /></Campo>
            <Enviar>Aplicar</Enviar>
          </div>
        </form>
      )}
    </>
  );
}
