import Link from 'next/link';
import { traerTodo } from '@/lib/traer-todo';
import { notFound } from 'next/navigation';
import { Paginador, armarUrl } from '@/components/svi/lista';
import { POR_PAGINA, numeroPagina, rangoPagina } from '@/lib/paginacion';
import { sesionInterna } from '@/lib/auth';
import { MEDIOS, cant, et, fecha, hoy, pesos } from '@/lib/format';
import { Aviso, Vacio } from '@/components/ui';
import { Enviar, ExportarCSV, Imprimir } from '@/components/client';
import { ajusteCuentaProveedor, registrarComprobanteProveedor, registrarPagoProveedor } from '../../acciones';
import { categoriasInsumo, nombreCategoria } from '@/lib/categorias-insumo';
import { FormProveedor } from '../FormProveedor';
import { Encabezado, Panel } from '@/components/svi/pagina';
import { Kpi } from '@/components/svi/kpi';
import { tonoEstado } from '@/components/svi/tonos';
import { Insignia } from '@/components/svi/insignias';
import { TablaApilada } from '@/components/svi/tabla-apilada';
import { Campo } from '@/components/svi/hoja';

export default async function Proveedor({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ok?: string; error?: string; facturas?: string; editar?: string; pagos_pagina?: string }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const { supabase } = await sesionInterna();
  const cats = await categoriasInsumo(supabase);
  const [{ data: p }, { data: s }, movs, { data: pagos, count: totalPagos }, { data: facturas }, { data: deps }] = await Promise.all([
    supabase.from('proveedores').select('*').eq('id', id).single(),
    supabase.from('v_saldos_proveedores').select('*').eq('proveedor_id', id).single(),
    // Todos los movimientos en tandas: el saldo acumulado necesita la cuenta completa.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    traerTodo<any>(() => supabase.from('cc_proveedores').select('*').eq('proveedor_id', id).order('fecha').order('created_at').order('id')),
    supabase.from('v_pagos_emitidos').select('*', { count: 'exact' }).eq('proveedor_id', id).order('fecha', { ascending: false }).order('created_at', { ascending: false }).order('id').range(...rangoPagina(numeroPagina(sp.pagos_pagina))),
    // todas las facturas (antes las últimas 200: las pendientes viejas quedaban afuera)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    traerTodo<any>(() => supabase.from('v_facturas_proveedores').select('*').eq('proveedor_id', id).order('vencimiento', { ascending: false }).order('id')).then((data) => ({ data })),
    supabase.from('depositos').select('id,nombre').eq('proveedor_id', id),
  ]);
  if (!p) notFound();
  const depIds = (deps ?? []).map((d) => d.id);
  const { data: stock } = depIds.length
    ? await supabase.from('v_stock_depositos').select('*').in('deposito_id', depIds).order('clase', { ascending: false }).order('nombre')
    : { data: [] };

  let acum = 0;
  const filas = (movs ?? []).map((m) => ({ ...m, saldo: (acum += Number(m.importe)) })).reverse();
  const verTodas = sp.facturas === 'todas';
  const pendientes = (facturas ?? []).filter((f) => f.estado !== 'pagada');
  const visibles = verTodas ? facturas ?? [] : pendientes;

  return (
    <>
      <Encabezado sobre="Administración · Compras"
        titulo={p.razon_social}
        bajada={<><Link href="/proveedores" className="link">← Proveedores</Link>{p.rubro && <> · {p.rubro}</>}{p.cuit && <> · CUIT {p.cuit}</>} · Plazo {p.dias_pago} días</>}
        acciones={<><Imprimir /><ExportarCSV nombre={`cc-${p.razon_social}`} filas={filas.map((m) => ({ Fecha: m.fecha, Concepto: et(m.tipo), Detalle: m.descripcion ?? '', Comprobante: m.comprobante ?? '', Importe: m.importe, Vence: m.vencimiento ?? '', Saldo: m.saldo }))} /></>}
      />
      <Aviso sp={sp} />
      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        <Kpi etiqueta="Les debemos" valor={pesos(s?.saldo)} />
        <Kpi etiqueta="Vencido" valor={pesos(s?.vencido)} tono={Number(s?.vencido) > 0 ? 'peligro' : 'ok'} />
        <Kpi etiqueta="A vencer" valor={pesos(Math.max(0, Number(s?.saldo ?? 0) - Number(s?.vencido ?? 0)))} detalle={`Último pago: ${fecha(s?.ultimo_pago)}`} />
      </div>

      <Panel
        titulo={verTodas ? `Facturas (${facturas?.length ?? 0})` : `Facturas pendientes de pago (${pendientes.length})`}
        className="mb-6"
        accion={<Link href={verTodas ? '?' : '?facturas=todas'} className="link text-xs">{verTodas ? 'Ver solo pendientes' : 'Ver todas, incluidas las pagadas'}</Link>}
      >
        <TablaApilada>
          <thead><tr><th>Fecha</th><th>Comprobante</th><th>Vence</th><th className="num">Importe</th><th className="num">Pagado</th><th className="num">Pendiente</th><th>Estado</th><th></th></tr></thead>
          <tbody>
            {visibles.map((f) => (
              <tr key={f.id}>
                <td>{fecha(f.fecha)}</td>
                <td>{et(f.tipo)} <span className="text-xs">{f.comprobante}</span><div className="max-w-xs truncate text-xs text-muted-foreground">{f.descripcion}</div></td>
                <td className={f.estado === 'vencida' ? 'text-destructive' : ''}>{fecha(f.vencimiento)}{f.dias_vencida ? <div className="text-xs">hace {f.dias_vencida} días</div> : null}</td>
                <td className="num">{pesos(f.importe)}</td>
                <td className="num text-success">{Number(f.cancelado) > 0 ? pesos(f.cancelado) : ''}</td>
                <td className="num font-medium">{Number(f.pendiente) > 0 ? pesos(f.pendiente) : ''}</td>
                <td><Insignia tono={tonoEstado(f.estado)}>{et(f.estado)}</Insignia>{Number(f.aplicado_manual) > 0 && <div className="text-xs text-muted-foreground">{pesos(f.aplicado_manual)} aplicado a mano</div>}</td>
                <td className="text-right print:hidden">{f.tipo === 'factura' && Number(f.pendiente) > 0 && <Link href={`/pagos/nuevo?factura=${f.id}`} className="link text-xs">Pagar</Link>}</td>
              </tr>
            ))}
          </tbody>
        </TablaApilada>
        {!visibles.length && <Vacio>{verTodas ? 'Sin facturas.' : 'No hay facturas pendientes.'}</Vacio>}
        <p className="mt-2 text-xs text-muted-foreground">Lo que se aplicó a mano a una factura la cancela primero; el resto de los pagos y notas de crédito cancelan las facturas que vencen antes.</p>
      </Panel>

      <Panel titulo="Movimientos de la cuenta">
        <TablaApilada>
          <thead><tr><th>Fecha</th><th>Concepto</th><th>Comprobante</th><th>Vence</th><th className="num">Debemos</th><th className="num">Pagado / a favor</th><th className="num">Saldo</th></tr></thead>
          <tbody>
            {filas.map((m) => (
              <tr key={m.id}>
                <td>{fecha(m.fecha)}</td>
                <td>{et(m.tipo)}<div className="max-w-sm truncate text-xs text-muted-foreground">{m.descripcion}</div></td>
                <td className="text-xs">{m.comprobante}</td>
                <td>{fecha(m.vencimiento)}</td>
                <td className="num">{m.importe > 0 ? pesos(m.importe) : ''}</td>
                <td className="num text-success">{m.importe < 0 ? pesos(-m.importe) : ''}</td>
                <td className="num font-medium">{pesos(m.saldo)}</td>
              </tr>
            ))}
          </tbody>
        </TablaApilada>
        {!filas.length && <Vacio>Sin movimientos.</Vacio>}
      </Panel>

      <Panel titulo={`Pagos (${totalPagos ?? 0})`} className="mt-6">
        <TablaApilada>
          <thead><tr><th>Fecha</th><th>Tipo</th><th>Número</th><th>Banco</th><th>Vencimiento</th><th className="num">Importe</th><th className="num">Aplicado a facturas</th><th></th></tr></thead>
          <tbody>
            {pagos?.map((x) => (
              <tr key={x.id}>
                <td>{fecha(x.fecha)}</td>
                <td>{et(x.medio)}{x.cheques_terceros && ' de terceros'}{x.notas && <div className="max-w-xs truncate text-xs text-muted-foreground">{x.notas}</div>}</td>
                <td className="text-xs">{x.numero ?? '—'}</td>
                <td className="text-xs">{x.banco ?? '—'}</td>
                <td>{fecha(x.fecha_acreditacion)}</td>
                <td className="num">{pesos(x.importe)}</td>
                <td className="num">{Number(x.aplicado) > 0 ? pesos(x.aplicado) : ''}</td>
                <td className="text-right"><Link href={`/pagos/${x.id}`} className="link text-xs">Aplicar →</Link></td>
              </tr>
            ))}
          </tbody>
        </TablaApilada>
        {!pagos?.length && <Vacio>Sin pagos registrados.</Vacio>}
        <Paginador total={totalPagos ?? 0} pagina={numeroPagina(sp.pagos_pagina)} porPagina={POR_PAGINA} href={(n) => armarUrl(`/proveedores/${id}`, { facturas: sp.facturas, pagos_pagina: n > 1 ? String(n) : undefined })({})} />
        <p className="mt-2 text-xs text-muted-foreground">Acá se ven los pagos cargados a nombre del proveedor. Los pagos cargados sin proveedor y aplicados a sus facturas aparecen en los movimientos de la cuenta.</p>
      </Panel>

      <Panel titulo="Stock nuestro en este proveedor" className="mt-6" accion={deps?.[0] && <Link href={`/depositos?d=${deps[0].id}`} className="link text-xs">Ingresos, ajustes y traslados →</Link>}>
        <TablaApilada>
          <thead><tr><th>Tipo</th><th>Código</th><th>Nombre</th><th>Marca</th><th className="num">Cantidad</th><th>Último mov.</th></tr></thead>
          <tbody>
            {stock?.map((x) => (
              <tr key={`${x.deposito_id}-${x.producto_id ?? x.insumo_id}`}>
                <td>{x.clase === 'producto' ? <Insignia tono="vino">Producto</Insignia> : <Insignia>{nombreCategoria(cats, x.categoria_id)}</Insignia>}</td>
                <td className="font-mono text-xs">{x.codigo}</td>
                <td>{x.nombre}</td>
                <td>{x.marca}</td>
                <td className={`num font-medium ${x.cantidad < 0 ? 'text-destructive' : ''}`}>{cant(x.cantidad)} {x.unidad}</td>
                <td>{fecha(x.ultimo_movimiento)}</td>
              </tr>
            ))}
          </tbody>
        </TablaApilada>
        {!stock?.length && <Vacio>No tiene stock nuestro.</Vacio>}
      </Panel>

      <div className="mt-6 grid gap-6 lg:grid-cols-2 print:hidden">
        <Panel titulo="Cargar factura o nota de crédito del proveedor">
          <form action={registrarComprobanteProveedor} className="grid gap-3 sm:grid-cols-2">
            <input type="hidden" name="proveedor_id" value={id} />
            <Campo etiqueta="Tipo">
              <select name="tipo" className="input w-full">
                <option value="factura">Factura (le debemos)</option>
                <option value="nota_credito">Nota de crédito (a nuestro favor)</option>
              </select>
            </Campo>
            <Campo etiqueta="Número *"><input name="numero" required className="input w-full" placeholder="A-0003-00000123" /></Campo>
            <Campo etiqueta="Fecha"><input type="date" name="fecha" defaultValue={hoy()} className="input w-full" /></Campo>
            <Campo etiqueta="Importe *"><input type="number" name="importe" step="0.01" min={0.01} required className="input w-full" /></Campo>
            <Campo etiqueta="Vencimiento" ayuda={`Vacío: fecha + ${p.dias_pago} días. No aplica a notas de crédito.`}><input type="date" name="vencimiento" className="input w-full" /></Campo>
            <Campo etiqueta="Descripción"><input name="descripcion" className="input w-full" placeholder="Fasón 600 bot. Malbec, etiquetas…" /></Campo>
            <div><Enviar>Registrar comprobante</Enviar></div>
          </form>
        </Panel>
        <Panel titulo="Registrar pago al proveedor" accion={<Link href={`/pagos/nuevo?proveedor=${id}`} className="link text-xs">Con cheques de la cartera →</Link>}>
          <form action={registrarPagoProveedor} className="grid gap-3 sm:grid-cols-2">
            <input type="hidden" name="proveedor_id" value={id} />
            <Campo etiqueta="Fecha del pago"><input type="date" name="fecha" defaultValue={hoy()} className="input w-full" /></Campo>
            <Campo etiqueta="Importe *"><input type="number" name="importe" step="0.01" min={0.01} required className="input w-full" /></Campo>
            <Campo etiqueta="Tipo de pago">
              <select name="medio" className="input w-full">{MEDIOS.map((m) => <option key={m} value={m}>{et(m)}</option>)}</select>
            </Campo>
            <Campo etiqueta="Número" ayuda="N° de cheque u operación. Obligatorio en cheques."><input name="numero" className="input w-full" /></Campo>
            <Campo etiqueta="Banco"><input name="banco" className="input w-full" /></Campo>
            <Campo etiqueta="Vencimiento" ayuda="Fecha de cobro del cheque / eCheq. Obligatoria en cheques."><input type="date" name="fecha_acreditacion" className="input w-full" /></Campo>
            <Campo etiqueta="Notas" className="sm:col-span-2"><input name="notas" className="input w-full" /></Campo>
            <div><Enviar confirmar="¿Registrar el pago? Un pago no se puede editar (se corrige con un ajuste).">Registrar pago</Enviar></div>
          </form>
        </Panel>
        <Panel titulo="Ajuste de cuenta">
          <form action={ajusteCuentaProveedor} className="grid gap-3 sm:grid-cols-2">
            <input type="hidden" name="proveedor_id" value={id} />
            <Campo etiqueta="Tipo">
              <select name="signo" className="input w-full">
                <option value="debito">Débito (aumenta lo que le debemos)</option>
                <option value="credito">Crédito (a nuestro favor)</option>
              </select>
            </Campo>
            <Campo etiqueta="Importe *"><input type="number" name="importe" step="0.01" min={0.01} required className="input w-full" /></Campo>
            <Campo etiqueta="Vencimiento"><input type="date" name="vencimiento" className="input w-full" /></Campo>
            <Campo etiqueta="Comprobante"><input name="comprobante" className="input w-full" /></Campo>
            <Campo etiqueta="Descripción *" className="sm:col-span-2"><input name="descripcion" required className="input w-full" placeholder="Saldo inicial, corrección de un pago…" /></Campo>
            <div><Enviar variante="secundario">Registrar ajuste</Enviar></div>
          </form>
          <p className="mt-2 text-xs text-muted-foreground">Para cargar la deuda que ya tenés hoy, cargá cada factura pendiente con su vencimiento, o un débito “Saldo inicial”.</p>
        </Panel>
        <Panel titulo="Datos del proveedor">
          <FormProveedor p={p} />
        </Panel>
      </div>
    </>
  );
}
