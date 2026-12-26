import { sesion } from '@/lib/auth';
import { Paginador, armarUrl } from '@/components/svi/lista';
import { POR_PAGINA, numeroPagina, rangoPagina } from '@/lib/paginacion';
import { et, fecha, hoy, pesos } from '@/lib/format';
import { Aviso } from '@/components/ui';
import { ItemsEditor } from '@/components/client';
import { BOTON, Encabezado, Panel, Vacio } from '@/components/svi/pagina';
import { Insignia } from '@/components/svi/insignias';
import { tonoEstado } from '@/components/svi/tonos';
import { EnviarSvi } from '@/components/svi/enviar';
import { Campo } from '@/components/svi/hoja';
import { crearConteo, crearDevolucion, revisarConteo, revisarDevolucion } from '../acciones';
import { BotonValor } from '@/components/boton-valor';

export default async function Conteos({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; d?: string; conteos_pagina?: string; dev_pagina?: string }> }) {
  const sp = await searchParams;
  const { supabase, interno } = await sesion();
  const { data: ds } = await supabase.from('distribuidores').select('id,razon_social').order('razon_social');
  const d = interno ? sp.d : ds?.[0]?.id;

  // Conteos y devoluciones de a 50 cada uno (antes, los últimos 30: uno pendiente más viejo no se veía)
  const pc = numeroPagina(sp.conteos_pagina);
  const pd = numeroPagina(sp.dev_pagina);
  const enlace = armarUrl('/conteos', { d: sp.d, conteos_pagina: sp.conteos_pagina, dev_pagina: sp.dev_pagina });
  const [{ data: conteos, count: nConteos }, { data: devs, count: nDevs }, { data: productos }, { data: stock }] = await Promise.all([
    supabase.from('conteos').select('*, distribuidores(razon_social), conteo_items(*, productos(nombre))', { count: 'exact' }).order('fecha', { ascending: false }).order('id').range(...rangoPagina(pc)),
    supabase.from('devoluciones').select('*, distribuidores(razon_social), devolucion_items(*, productos(nombre))', { count: 'exact' }).order('fecha', { ascending: false }).order('id').range(...rangoPagina(pd)),
    supabase.from('productos').select('id,sku,nombre').eq('activo', true).order('marca').order('nombre'),
    d ? supabase.from('v_stock').select('*').eq('distribuidor_id', d) : Promise.resolve({ data: [] }),
  ]);
  const st = (p: string) => stock?.find((s) => s.producto_id === p);
  const opciones = (productos ?? []).map((p) => ({ ...p, firme: st(p.id)?.firme ?? 0, consignacion: st(p.id)?.consignacion ?? 0 })).filter((p) => p.firme > 0 || p.consignacion > 0);

  const caja = 'h-11 w-full rounded-lg border border-border bg-card px-3 text-sm text-foreground md:h-9';
  const nombreD = d ? ds?.find((x) => x.id === d)?.razon_social : null;

  return (
    <div className="font-svi">
      <Encabezado sobre={interno ? 'Red de Distribuidores' : 'Mi negocio'}
        titulo="Conteos y devoluciones"
        bajada="El conteo físico corrige diferencias de stock (los faltantes de consignación se cobran). Las devoluciones restan stock y, si eran en firme, generan nota de crédito." />
      <Aviso sp={sp} />
      {interno && (
        <form action="/conteos" className="mb-5 flex flex-wrap items-end gap-2">
          <label className="min-w-0 flex-1 basis-64 text-xs text-muted-foreground md:max-w-md">Distribuidor
            <select name="d" defaultValue={sp.d ?? ''} className={`mt-1 ${caja}`}>
              <option value="">Elegí un distribuidor para cargar un conteo o devolución…</option>
              {ds?.map((x) => <option key={x.id} value={x.id}>{x.razon_social}</option>)}
            </select>
          </label>
          <button className={BOTON.borde}>Elegir</button>
        </form>
      )}

      {d && (
        <div className="mb-6 grid gap-6 xl:grid-cols-2">
          <Panel titulo="Cargar conteo físico" bajada={interno && nombreD ? nombreD : 'Completá solo lo que contaste; los vacíos no se modifican.'}>
            <form action={crearConteo} className="space-y-4">
              <input type="hidden" name="distribuidor_id" value={d} />
              <div className="grid gap-4 sm:grid-cols-[auto_1fr]">
                <Campo etiqueta="Fecha del conteo"><input type="date" name="fecha" defaultValue={hoy()} className={caja} /></Campo>
                <Campo etiqueta="Notas"><input name="notas" className={caja} /></Campo>
              </div>
              {/* Una sola grilla para PC y celular: cada casillero aparece una vez en el formulario */}
              <div className="divide-y divide-border rounded-xl border border-border">
                <div className="hidden grid-cols-[1fr_7rem_7rem] gap-3 px-3 py-2 text-[11px] uppercase tracking-[0.1em] text-muted-foreground sm:grid">
                  <span>Producto</span><span>Firme</span><span>Consignación</span>
                </div>
                {productos?.map((p) => {
                  const s = st(p.id);
                  const conConsig = (s?.consignacion ?? 0) > 0 || interno;
                  return (
                    <div key={p.id} className="grid grid-cols-2 items-center gap-x-3 gap-y-1.5 px-3 py-2.5 sm:grid-cols-[1fr_7rem_7rem]">
                      <span className="col-span-2 text-sm font-medium sm:col-span-1">{p.nombre}</span>
                      <label className="text-xs text-muted-foreground"><span className="sm:sr-only">Firme · </span>sistema {s?.firme ?? 0}
                        <input name={`c_firme_${p.id}`} type="number" min={0} inputMode="numeric" aria-label={`${p.nombre}: contado en firme`} className={`mt-1 ${caja}`} placeholder={String(s?.firme ?? 0)} />
                      </label>
                      <label className="text-xs text-muted-foreground"><span className="sm:sr-only">Consignación · </span>sistema {s?.consignacion ?? 0}
                        {conConsig
                          ? <input name={`c_consignacion_${p.id}`} type="number" min={0} inputMode="numeric" aria-label={`${p.nombre}: contado en consignación`} className={`mt-1 ${caja}`} placeholder={String(s?.consignacion ?? 0)} />
                          : <span className="mt-1 block py-2">—</span>}
                      </label>
                    </div>
                  );
                })}
              </div>
              <EnviarSvi>Enviar conteo</EnviarSvi>
            </form>
          </Panel>
          <Panel titulo="Registrar devolución">
            <form action={crearDevolucion} className="space-y-4">
              <input type="hidden" name="distribuidor_id" value={d} />
              <div className="grid gap-4 sm:grid-cols-[auto_1fr]">
                <Campo etiqueta="Fecha"><input type="date" name="fecha" defaultValue={hoy()} className={caja} /></Campo>
                <Campo etiqueta="Motivo"><input name="motivo" required className={caja} placeholder="Rotura, vencimiento de consignación, error de pedido…" /></Campo>
              </div>
              <ItemsEditor productos={opciones} conModalidad mostrarStock />
              <EnviarSvi>Registrar devolución</EnviarSvi>
            </form>
          </Panel>
        </div>
      )}

      <div className="grid gap-6 xl:grid-cols-2">
        <Panel titulo="Conteos" bajada={nConteos ? `${nConteos} en total` : undefined}>
          {conteos?.length ? (
            <ul className="space-y-3">
              {conteos.map((c) => {
                const difs = (c.conteo_items as { producto_id: string; modalidad: string; diferencia: number; cantidad_sistema: number; cantidad_contada: number; productos: { nombre: string } }[]).filter((i) => i.diferencia !== 0);
                return (
                  <li key={c.id} className="rounded-xl border border-border p-3 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span><b className="tabular-nums">{fecha(c.fecha)}</b>{interno && ` · ${c.distribuidores?.razon_social}`} · {c.conteo_items.length} renglones</span>
                      <Insignia tono={tonoEstado(c.estado)}>{et(c.estado)}</Insignia>
                    </div>
                    {difs.length ? (
                      <ul className="mt-2 space-y-0.5 text-xs">
                        {difs.map((i) => (
                          <li key={i.producto_id + i.modalidad}>
                            {i.productos.nombre} ({et(i.modalidad)}): sistema {i.cantidad_sistema}, contado {i.cantidad_contada} →{' '}
                            <b className={i.diferencia < 0 ? 'text-destructive' : 'text-success'}>{i.diferencia > 0 ? '+' : ''}{i.diferencia}</b>
                          </li>
                        ))}
                      </ul>
                    ) : <div className="mt-1 text-xs text-success">Sin diferencias</div>}
                    {interno && c.estado === 'pendiente' && (
                      <form action={revisarConteo} className="mt-3 flex flex-wrap gap-2">
                        <input type="hidden" name="id" value={c.id} />
                        <BotonValor name="accion" value="aprobar" className={BOTON.primario}>Aprobar y ajustar stock</BotonValor>
                        <BotonValor name="accion" value="rechazar" className="btn-peligro">Rechazar</BotonValor>
                      </form>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : <Vacio titulo="Sin conteos" texto={d ? 'Cargá el primero arriba.' : undefined} />}
          <Paginador total={nConteos ?? 0} pagina={pc} porPagina={POR_PAGINA} href={(n) => enlace({ conteos_pagina: n > 1 ? String(n) : undefined })} />
        </Panel>

        <Panel titulo="Devoluciones" bajada={nDevs ? `${nDevs} en total` : undefined}>
          {devs?.length ? (
            <ul className="space-y-3">
              {devs.map((v) => (
                <li key={v.id} className="rounded-xl border border-border p-3 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span><b className="tabular-nums">{fecha(v.fecha)}</b>{interno && ` · ${v.distribuidores?.razon_social}`} · {v.motivo}</span>
                    <Insignia tono={tonoEstado(v.estado)}>{et(v.estado)}</Insignia>
                  </div>
                  <ul className="mt-2 space-y-0.5 text-xs">
                    {(v.devolucion_items as { id: string; cantidad: number; modalidad: string; precio_unitario: number; productos: { nombre: string } }[]).map((i) => (
                      <li key={i.id}>{i.cantidad} × {i.productos.nombre} ({et(i.modalidad)}) {i.modalidad === 'firme' && `· NC ${pesos(i.cantidad * i.precio_unitario)}`}</li>
                    ))}
                  </ul>
                  {interno && v.estado === 'pendiente' && (
                    <form action={revisarDevolucion} className="mt-3 flex flex-wrap gap-2">
                      <input type="hidden" name="id" value={v.id} />
                      <BotonValor name="accion" value="aprobar" className={BOTON.primario}>Aprobar (recibida)</BotonValor>
                      <BotonValor name="accion" value="rechazar" className="btn-peligro">Rechazar</BotonValor>
                    </form>
                  )}
                </li>
              ))}
            </ul>
          ) : <Vacio titulo="Sin devoluciones" />}
          <Paginador total={nDevs ?? 0} pagina={pd} porPagina={POR_PAGINA} href={(n) => enlace({ dev_pagina: n > 1 ? String(n) : undefined })} />
        </Panel>
      </div>
    </div>
  );
}
