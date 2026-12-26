import { sesion } from '@/lib/auth';
import { cartera } from '@/lib/cartera';
import { et, fecha, numero, pesos } from '@/lib/format';
import Link from 'next/link';
import { Plus } from 'lucide-react';
import { Aviso } from '@/components/ui';
import { BOTON, Encabezado, Vacio } from '@/components/svi/pagina';
import { Kpi } from '@/components/svi/kpi';
import { Insignia } from '@/components/svi/insignias';
import { Dato, Hoja, NumeroGrande } from '@/components/svi/hoja';
import { Enviar, ExportarCSV } from '@/components/client';
import { anularVenta } from '../acciones';
import { consultaVentas } from '@/lib/consultas/ventas';
import { Chip, FilaTarjeta, ListaAdaptable, Paginador, armarUrl } from '@/components/svi/lista';
import { POR_PAGINA, numeroPagina, rangoPagina } from '@/lib/paginacion';

export default async function Ventas({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; d?: string; desde?: string; hasta?: string; v?: string; pagina?: string; ver?: string }> }) {
  const sp = await searchParams;
  const { supabase, interno, user } = await sesion();
  const c = interno ? await cartera(supabase, sp.v, user.id) : null;
  const pagina = numeroPagina(sp.pagina);
  // La lista va de a 50 por página; el total del período (unidades e importe, sin anuladas) lo suma la base
  // con est_sellout por distribuidor, así abarca todas las ventas filtradas y no solo las que se ven.
  const q = consultaVentas(supabase, { d: sp.d, desde: sp.desde, hasta: sp.hasta, ids: c?.ids ?? null }, { count: 'exact' }).range(...rangoPagina(pagina));
  const [{ data: ventas, count }, { data: ds }, { data: totales, error: errTot }] = await Promise.all([
    q,
    interno ? supabase.from('distribuidores').select('id,razon_social').order('razon_social') : Promise.resolve({ data: [] }),
    supabase.rpc('est_sellout', { p_desde: sp.desde || '1900-01-01', p_hasta: sp.hasta || '2999-12-31', p_dim: 'distribuidor', p_distribuidor: sp.d || null }),
  ]);
  if (errTot) throw new Error(errTot.message);

  type Item = { cantidad: number; modalidad: string; precio_venta: number | null; productos: { nombre: string } };
  const porDist = ((totales ?? []) as { clave: string; unidades: number; importe: number }[]).filter((t) => !c?.ids || c.ids.includes(t.clave));
  const unidades = porDist.reduce((s, t) => s + Number(t.unidades), 0);
  const importe = porDist.reduce((s, t) => s + Number(t.importe), 0);
  const base = { d: sp.d, desde: sp.desde, hasta: sp.hasta, v: sp.v };
  const url = armarUrl('/ventas', { ...base, pagina: sp.pagina });
  const filtro = (cambios: Record<string, string | undefined>) => armarUrl('/ventas', base)({ ...cambios, pagina: undefined });
  type Venta = { id: string; fecha: string; anulada: boolean; comprobante: string | null; distribuidores: { razon_social: string } | null; clientes: { razon_social: string } | null; venta_items: Item[] };
  const filas = (ventas ?? []) as unknown as Venta[];
  const unid = (v: Venta) => v.venta_items.reduce((a, i) => a + i.cantidad, 0);
  const imp = (v: Venta) => v.venta_items.reduce((a, i) => a + i.cantidad * Number(i.precio_venta ?? 0), 0);
  const elegido = filas.find((v) => v.id === sp.ver);
  const mia = c?.vendedores.some((x) => x.id === c.yo);
  const nombreD = sp.d ? ds?.find((d) => d.id === sp.d)?.razon_social : null;
  const hayFiltro = !!(sp.d || sp.desde || sp.hasta || sp.v);
  const anular = (v: Venta) => interno && !v.anulada && (
    <form action={anularVenta}><input type="hidden" name="id" value={v.id} /><Enviar variante="peligro" confirmar="¿Anular esta venta? Se repone el stock y se revierte la deuda de consignación.">Anular</Enviar></form>
  );

  return (
    <div className="font-svi">
      <Encabezado sobre={interno ? 'Red · Ventas' : 'Mi negocio'}
        titulo={interno ? 'Ventas de distribuidores' : 'Mis ventas'}
        bajada={interno ? 'Sell-out: lo que cada distribuidor le vende a sus clientes' : 'Registrá lo que le vendés a tus clientes: se descuenta de tu stock'}
        acciones={<><ExportarCSV nombre="ventas" exportar={{ clave: 'ventas', filtros: { d: sp.d, desde: sp.desde, hasta: sp.hasta, v: sp.v } }} /><Link href="/ventas/nueva" className={BOTON.primario}><Plus className="h-4 w-4" aria-hidden />Registrar venta</Link></>} />
      {!elegido && <Aviso sp={sp} />}

      <div className="mb-6 grid grid-cols-1 gap-3 min-[420px]:grid-cols-3">
        <Kpi etiqueta="Ventas" valor={numero(count ?? 0)} detalle={sp.desde || sp.hasta ? `${sp.desde ? fecha(sp.desde) : 'el inicio'} – ${sp.hasta ? fecha(sp.hasta) : 'hoy'}` : 'Todo el período'} />
        <Kpi etiqueta="Unidades" valor={numero(unidades)} detalle="Sin anuladas" orden={1} />
        <Kpi etiqueta="Importe" valor={pesos(importe)} detalle="Sin anuladas" orden={2} />
      </div>

      <div className="mb-4 space-y-3">
        <form action="/ventas" className="flex flex-wrap items-end gap-2">
          {sp.v && <input type="hidden" name="v" value={sp.v} />}
          {interno && (
            <label className="min-w-0 flex-1 basis-56 text-xs text-muted-foreground">Distribuidor
              <select name="d" defaultValue={sp.d ?? ''} className="mt-1 h-11 w-full rounded-lg border border-border bg-card px-3 text-sm text-foreground md:h-9">
                <option value="">Todos los distribuidores</option>
                {ds?.filter((d) => !c?.ids || c.ids.includes(d.id)).map((d) => <option key={d.id} value={d.id}>{d.razon_social}</option>)}
              </select>
            </label>
          )}
          <label className="text-xs text-muted-foreground">Desde<input type="date" name="desde" defaultValue={sp.desde} className="mt-1 block h-11 rounded-lg border border-border bg-card px-3 text-sm text-foreground md:h-9" /></label>
          <label className="text-xs text-muted-foreground">Hasta<input type="date" name="hasta" defaultValue={sp.hasta} className="mt-1 block h-11 rounded-lg border border-border bg-card px-3 text-sm text-foreground md:h-9" /></label>
          <button className={BOTON.borde}>Filtrar</button>
        </form>
        {(hayFiltro || (c && c.vendedores.length > 0)) && (
          <div className="flex flex-wrap items-center gap-1.5">
            {c && c.vendedores.length > 0 && (mia
              ? <Chip href={filtro({ v: c.v === c.yo ? undefined : c.yo })} activo={c.v === c.yo}>Mi cartera</Chip>
              : c.v ? <Chip href={filtro({ v: undefined })} activo>Cartera de {c.vendedores.find((x) => x.id === c.v)?.nombre}</Chip> : null)}
            {sp.d && <Chip href={filtro({ d: undefined })} activo>{nombreD ?? 'Distribuidor'}</Chip>}
            {(sp.desde || sp.hasta) && <Chip href={filtro({ desde: undefined, hasta: undefined })} activo>Período</Chip>}
            {hayFiltro && <Link href="/ventas" className="ml-auto text-sm font-medium text-primary hover:underline">Limpiar</Link>}
          </div>
        )}
      </div>

      <ListaAdaptable
        vacio={filas.length ? undefined : hayFiltro
          ? <Vacio titulo="No hay ventas con estos filtros" texto="Probá con otro período o tocá Limpiar." />
          : <Vacio titulo="Todavía no hay ventas registradas" texto={interno ? undefined : 'Cargá la primera con «Registrar venta».'} />}
        tabla={
          <table className="tabla w-full text-sm">
            <thead><tr><th>Fecha</th>{interno && <th>Distribuidor</th>}<th>Cliente</th><th>Comprobante</th><th>Productos</th><th className="num">Unid.</th><th className="num">Importe</th>{interno && <th></th>}</tr></thead>
            <tbody>
              {filas.map((v) => (
                <tr key={v.id} className={`${v.anulada ? 'opacity-60' : ''} ${sp.ver === v.id ? 'bg-primary/5' : ''}`}>
                  <td className="tabular-nums"><Link href={url({ ver: v.id })} scroll={false} className="link">{fecha(v.fecha)}</Link></td>
                  {interno && <td>{v.distribuidores?.razon_social}</td>}
                  <td>{v.clientes?.razon_social ?? <span className="text-muted-foreground">Consumidor final</span>}</td>
                  <td className="text-xs">{v.comprobante}</td>
                  <td className="whitespace-normal text-xs">
                    {v.venta_items.map((i, k) => (
                      <div key={k}>{i.cantidad} × {i.productos.nombre} {i.modalidad === 'consignacion' && <Insignia tono="info">consig.</Insignia>}</div>
                    ))}
                  </td>
                  <td className="num">{numero(unid(v))}</td>
                  <td className="num">{pesos(imp(v))}</td>
                  {interno && <td>{v.anulada ? <Insignia tono="peligro">Anulada</Insignia> : anular(v)}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        }
        tarjetas={filas.map((v) => (
          <li key={v.id}><FilaTarjeta href={url({ ver: v.id })} activa={sp.ver === v.id}
            titulo={v.clientes?.razon_social ?? 'Consumidor final'}
            detalle={[fecha(v.fecha), interno ? v.distribuidores?.razon_social : null, v.comprobante].filter(Boolean).join(' · ')}
            estado={<>{v.anulada && <Insignia tono="peligro">Anulada</Insignia>}{v.venta_items.some((i) => i.modalidad === 'consignacion') && <Insignia tono="info">Consignación</Insignia>}</>}
            cifra={pesos(imp(v))} subcifra={`${numero(unid(v))} u.`} /></li>
        ))}
      />
      <Paginador total={count ?? 0} pagina={pagina} porPagina={POR_PAGINA} href={(n) => url({ pagina: n > 1 ? String(n) : undefined })} />
      {!interno && <p className="mt-3 text-xs text-muted-foreground">¿Te equivocaste al cargar una venta? Avisanos y la anulamos.</p>}

      {elegido && (
        <Hoja cerrar={url({})} sobre={fecha(elegido.fecha)} titulo={elegido.clientes?.razon_social ?? 'Consumidor final'}
          insignias={elegido.anulada ? <Insignia tono="peligro">Anulada</Insignia> : undefined}
          pie={anular(elegido) || undefined}>
          <Aviso sp={sp} />
          <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2">
            <NumeroGrande etiqueta="Importe" valor={pesos(imp(elegido))} />
            <NumeroGrande etiqueta="Unidades" valor={numero(unid(elegido))} />
          </div>
          <dl className="grid grid-cols-2 gap-4 rounded-xl border border-border bg-card p-4">
            {interno && <Dato etiqueta="Distribuidor">{elegido.distribuidores?.razon_social ?? '—'}</Dato>}
            <Dato etiqueta="Comprobante">{elegido.comprobante || '—'}</Dato>
          </dl>
          <ul className="divide-y divide-border rounded-xl border border-border bg-card">
            {elegido.venta_items.map((i, k) => (
              <li key={k} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                <span className="min-w-0 flex-1">{i.productos.nombre}{i.modalidad === 'consignacion' && <Insignia tono="info" className="ml-2">Consignación</Insignia>}</span>
                <span className="tabular-nums text-muted-foreground">{numero(i.cantidad)} × {pesos(i.precio_venta)}</span>
              </li>
            ))}
          </ul>
        </Hoja>
      )}
    </div>
  );
}
