import { sesion } from '@/lib/auth';
import { Paginador, armarUrl } from '@/components/svi/lista';
import { POR_PAGINA, numeroPagina, rangoPagina } from '@/lib/paginacion';
import { et, fecha, hoy, pesos } from '@/lib/format';
import { Aviso, Badge, Campo, Card, Filtros, Tabla, Vacio, PageHeader } from '@/components/ui';
import { Enviar, ItemsEditor } from '@/components/client';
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

  return (
    <>
      <PageHeader sobre={interno ? 'Red de Distribuidores' : 'Mi negocio'}
        titulo="Conteos y devoluciones"
        sub="El conteo físico corrige diferencias de stock (los faltantes de consignación se cobran). Las devoluciones restan stock y, si eran en firme, generan nota de crédito."
      />
      <Aviso sp={sp} />
      {interno && (
        <Filtros>
          <select name="d" defaultValue={sp.d ?? ''} className="input">
            <option value="">Elegí un distribuidor para cargar un conteo o devolución…</option>
            {ds?.map((x) => <option key={x.id} value={x.id}>{x.razon_social}</option>)}
          </select>
          <button className="btn-sec">Elegir</button>
        </Filtros>
      )}

      {d && (
        <div className="mb-6 grid gap-6 xl:grid-cols-2">
          <Card titulo="Cargar conteo físico">
            <form action={crearConteo} className="space-y-3">
              <input type="hidden" name="distribuidor_id" value={d} />
              <div className="flex flex-wrap gap-3">
                <Campo label="Fecha del conteo"><input type="date" name="fecha" defaultValue={hoy()} className="input" /></Campo>
                <Campo label="Notas" className="flex-1"><input name="notas" className="input w-full" /></Campo>
              </div>
              <Tabla>
                <thead><tr><th>Producto</th><th className="num">Sistema firme</th><th>Contado firme</th><th className="num">Sistema consig.</th><th>Contado consig.</th></tr></thead>
                <tbody>
                  {productos?.map((p) => {
                    const s = st(p.id);
                    return (
                      <tr key={p.id}>
                        <td>{p.nombre}</td>
                        <td className="num text-muted-foreground">{s?.firme ?? 0}</td>
                        <td><input name={`c_firme_${p.id}`} type="number" min={0} className="input w-24 py-1" placeholder={String(s?.firme ?? 0)} /></td>
                        <td className="num text-muted-foreground">{s?.consignacion ?? 0}</td>
                        <td>{(s?.consignacion ?? 0) > 0 || interno ? <input name={`c_consignacion_${p.id}`} type="number" min={0} className="input w-24 py-1" placeholder={String(s?.consignacion ?? 0)} /> : <span className="text-xs text-muted-foreground">—</span>}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </Tabla>
              <p className="text-xs text-muted-foreground">Completá solo lo que contaste; los vacíos no se modifican.</p>
              <Enviar>Enviar conteo</Enviar>
            </form>
          </Card>
          <Card titulo="Registrar devolución">
            <form action={crearDevolucion} className="space-y-3">
              <input type="hidden" name="distribuidor_id" value={d} />
              <div className="flex flex-wrap gap-3">
                <Campo label="Fecha"><input type="date" name="fecha" defaultValue={hoy()} className="input" /></Campo>
                <Campo label="Motivo" className="flex-1"><input name="motivo" required className="input w-full" placeholder="Rotura, vencimiento de consignación, error de pedido…" /></Campo>
              </div>
              <ItemsEditor productos={opciones} conModalidad mostrarStock />
              <Enviar>Registrar devolución</Enviar>
            </form>
          </Card>
        </div>
      )}

      <div className="grid gap-6 xl:grid-cols-2">
        <Card titulo="Conteos">
          {conteos?.length ? (
            <div className="space-y-4">
              {conteos.map((c) => {
                const difs = (c.conteo_items as { producto_id: string; modalidad: string; diferencia: number; cantidad_sistema: number; cantidad_contada: number; productos: { nombre: string } }[]).filter((i) => i.diferencia !== 0);
                return (
                  <div key={c.id} className="rounded-lg border border-border p-3 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span><b>{fecha(c.fecha)}</b>{interno && ` · ${c.distribuidores?.razon_social}`} · {c.conteo_items.length} renglones</span>
                      <Badge estado={c.estado}>{et(c.estado)}</Badge>
                    </div>
                    {difs.length ? (
                      <ul className="mt-2 text-xs">
                        {difs.map((i) => (
                          <li key={i.producto_id + i.modalidad}>
                            {i.productos.nombre} ({et(i.modalidad)}): sistema {i.cantidad_sistema}, contado {i.cantidad_contada} →{' '}
                            <b className={i.diferencia < 0 ? 'text-destructive' : 'text-success'}>{i.diferencia > 0 ? '+' : ''}{i.diferencia}</b>
                          </li>
                        ))}
                      </ul>
                    ) : <div className="mt-1 text-xs text-success">Sin diferencias</div>}
                    {interno && c.estado === 'pendiente' && (
                      <form action={revisarConteo} className="mt-2 flex gap-2">
                        <input type="hidden" name="id" value={c.id} />
                        <BotonValor name="accion" value="aprobar" className="btn py-1">Aprobar y ajustar stock</BotonValor>
                        <BotonValor name="accion" value="rechazar" className="btn-peligro py-1">Rechazar</BotonValor>
                      </form>
                    )}
                  </div>
                );
              })}
            </div>
          ) : <Vacio>Sin conteos.</Vacio>}
          <Paginador total={nConteos ?? 0} pagina={pc} porPagina={POR_PAGINA} href={(n) => enlace({ conteos_pagina: n > 1 ? String(n) : undefined })} />
        </Card>

        <Card titulo="Devoluciones">
          {devs?.length ? (
            <div className="space-y-4">
              {devs.map((v) => (
                <div key={v.id} className="rounded-lg border border-border p-3 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span><b>{fecha(v.fecha)}</b>{interno && ` · ${v.distribuidores?.razon_social}`} · {v.motivo}</span>
                    <Badge estado={v.estado}>{et(v.estado)}</Badge>
                  </div>
                  <ul className="mt-2 text-xs">
                    {(v.devolucion_items as { id: string; cantidad: number; modalidad: string; precio_unitario: number; productos: { nombre: string } }[]).map((i) => (
                      <li key={i.id}>{i.cantidad} × {i.productos.nombre} ({et(i.modalidad)}) {i.modalidad === 'firme' && `· NC ${pesos(i.cantidad * i.precio_unitario)}`}</li>
                    ))}
                  </ul>
                  {interno && v.estado === 'pendiente' && (
                    <form action={revisarDevolucion} className="mt-2 flex gap-2">
                      <input type="hidden" name="id" value={v.id} />
                      <BotonValor name="accion" value="aprobar" className="btn py-1">Aprobar (recibida)</BotonValor>
                      <BotonValor name="accion" value="rechazar" className="btn-peligro py-1">Rechazar</BotonValor>
                    </form>
                  )}
                </div>
              ))}
            </div>
          ) : <Vacio>Sin devoluciones.</Vacio>}
          <Paginador total={nDevs ?? 0} pagina={pd} porPagina={POR_PAGINA} href={(n) => enlace({ dev_pagina: n > 1 ? String(n) : undefined })} />
        </Card>
      </div>
    </>
  );
}
