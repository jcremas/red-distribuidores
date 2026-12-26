import Link from 'next/link';
import { sesionBodega } from '@/lib/auth';
import { et, hoy, kg, pesos } from '@/lib/format';
import { Aviso, Vacio } from '@/components/ui';
import { Enviar } from '@/components/client';
import { guardarAcuerdo, guardarPreciosAcuerdo } from '../../acciones';
import { Encabezado, Panel } from '@/components/svi/pagina';
import { tonoDeColor } from '@/components/svi/tonos';
import { Insignia } from '@/components/svi/insignias';
import { TablaApilada } from '@/components/svi/tabla-apilada';
import { Campo } from '@/components/svi/hoja';

export default async function Acuerdos({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; c?: string }> }) {
  const sp = await searchParams;
  const { supabase, enologo, interno } = await sesionBodega();
  const actual = Number(hoy().slice(0, 4));
  const c = /^\d{4}$/.test(sp.c ?? '') ? Number(sp.c) : actual;
  const [{ data: acuerdos }, { data: productores }, { data: precios }] = await Promise.all([
    supabase.from('v_acuerdos_uva').select('*').eq('campania', c).order('productor'),
    supabase.rpc('propietarios_bodega'),
    interno ? supabase.from('acuerdos_uva_precios').select('*') : Promise.resolve({ data: [] as never[] }),
  ]);
  const precio = new Map((precios ?? []).map((x: { acuerdo_id: string; precio_kg: number | null; precio_servicio: number | null; unidad_servicio: string }) => [x.acuerdo_id, x]));
  const prods = (productores ?? []) as { id: string; nombre: string }[];
  const lista = acuerdos ?? [];

  const campos = (a?: (typeof lista)[number]) => (
    <>
      <Campo etiqueta="Productor" className="lg:col-span-2">
        <select name="proveedor_id" required defaultValue={a?.proveedor_id ?? ''} className="input w-full">
          <option value="">— Elegí —</option>
          {prods.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
        </select>
      </Campo>
      <Campo etiqueta="Tipo">
        <select name="tipo" defaultValue={a?.tipo ?? 'compra'} className="input w-full">
          <option value="compra">Compra de uva</option>
          <option value="elaboracion">Elaboración a su nombre</option>
        </select>
      </Campo>
      <Campo etiqueta="Campaña"><input name="campania" required inputMode="numeric" defaultValue={a?.campania ?? c} className="input w-full" /></Campo>
      <Campo etiqueta="Varietal"><input name="varietal" defaultValue={a?.varietal ?? ''} className="input w-full" /></Campo>
      <Campo etiqueta="Origen"><input name="origen" defaultValue={a?.origen ?? ''} className="input w-full" /></Campo>
      <Campo etiqueta="Kg estimados"><input name="kg_estimados" inputMode="decimal" defaultValue={a?.kg_estimados ?? ''} className="input w-full" /></Campo>
      <Campo etiqueta="Notas" className="lg:col-span-4"><input name="notas" defaultValue={a?.notas ?? ''} className="input w-full" placeholder="Condiciones, contacto, calidad esperada…" /></Campo>
    </>
  );

  return (
    <>
      <Encabezado sobre="Bodega · Elaboración"
        titulo={`Acuerdos con productores · ${c}`}
        bajada={<><Link href="/bodega/vendimia" className="link">← Vendimia</Link> · qué uva esperamos de cada productor. Los precios los ve y carga solo el equipo interno.</>}
      />
      <Aviso sp={sp} />
      {!prods.length && (
        <Panel className="mb-6"><p className="text-sm text-muted-foreground">Los productores son proveedores de la app. Pedile al administrador que los cargue en Proveedores.</p></Panel>
      )}

      {enologo && prods.length > 0 && (
        <Panel titulo="Nuevo acuerdo" className="mb-6">
          <form action={guardarAcuerdo} className="grid gap-3 md:grid-cols-3 lg:grid-cols-6">
            {campos()}
            <div className="flex items-end"><Enviar>Crear acuerdo</Enviar></div>
          </form>
        </Panel>
      )}

      <form className="mb-4 flex items-end gap-2" method="get">
        <Campo etiqueta="Campaña"><input name="c" defaultValue={c} inputMode="numeric" className="input w-24" /></Campo>
        <button className="btn-sec">Ver</button>
      </form>

      <Panel>
        {!lista.length ? <Vacio>No hay acuerdos en la campaña {c}.</Vacio> : (
          <TablaApilada>
            <thead><tr><th>Productor</th><th>Tipo</th><th>Uva</th><th className="text-right">Estimado</th><th className="text-right">Recibido</th><th>Avance</th>{interno && <th>Precio</th>}<th></th></tr></thead>
            <tbody>
              {lista.map((a) => {
                const pct = a.kg_estimados ? Math.min(100, (Number(a.kg_recibidos) * 100) / Number(a.kg_estimados)) : null;
                return (
                  <tr key={a.id} className={a.activo ? '' : 'text-muted-foreground'}>
                    <td className="font-medium">{a.productor}{!a.activo && <span className="ml-2"><Insignia>Inactivo</Insignia></span>}</td>
                    <td><Insignia tono={tonoDeColor(a.tipo === 'elaboracion' ? 'azul' : 'vino')}>{et(a.tipo)}</Insignia></td>
                    <td>{[a.varietal, a.origen].filter(Boolean).join(' · ') || '—'}{a.notas && <div className="text-xs text-muted-foreground">{a.notas}</div>}</td>
                    <td className="text-right tabular-nums">{a.kg_estimados ? kg(a.kg_estimados) : '—'}</td>
                    <td className="text-right tabular-nums">{kg(a.kg_recibidos)} <span className="text-xs text-muted-foreground">({a.recepciones})</span></td>
                    <td>
                      {pct != null && (
                        <span className="inline-flex items-center gap-2">
                          <span className="inline-block h-2 w-24 rounded-full bg-muted"><span className="svi-barra-h block h-2 rounded-full bg-primary" style={{ width: `${pct}%` }} /></span>
                          <span className="text-xs tabular-nums text-muted-foreground">{Math.round(pct)}%</span>
                        </span>
                      )}
                    </td>
                    {interno && (() => {
                      const pr = precio.get(a.id);
                      return (
                        <td className="text-xs">
                          {a.tipo === 'compra'
                            ? pr?.precio_kg ? `${pesos(pr.precio_kg)} / kg` : '—'
                            : pr?.precio_servicio ? `${pesos(pr.precio_servicio)} / ${pr.unidad_servicio === 'litro' ? 'L' : 'kg'}` : '—'}
                          <details>
                            <summary className="cursor-pointer link">Precio</summary>
                            <form action={guardarPreciosAcuerdo} className="mt-2 flex flex-wrap items-end gap-2">
                              <input type="hidden" name="acuerdo_id" value={a.id} />
                              {a.tipo === 'compra' ? (
                                <input name="precio_kg" defaultValue={pr?.precio_kg ?? ''} inputMode="decimal" placeholder="$ por kg" className="input w-28 py-1" />
                              ) : (
                                <>
                                  <input name="precio_servicio" defaultValue={pr?.precio_servicio ?? ''} inputMode="decimal" placeholder="$ servicio" className="input w-28 py-1" />
                                  <select name="unidad_servicio" defaultValue={pr?.unidad_servicio ?? 'kg'} aria-label="Unidad" className="input py-1"><option value="kg">por kg</option><option value="litro">por litro</option></select>
                                </>
                              )}
                              <Enviar variante="secundario">Guardar</Enviar>
                            </form>
                          </details>
                        </td>
                      );
                    })()}
                    <td>
                      {enologo && (
                        <details>
                          <summary className="cursor-pointer text-xs link">Editar</summary>
                          <form action={guardarAcuerdo} className="mt-2 grid w-[36rem] max-w-full gap-2 md:grid-cols-3">
                            <input type="hidden" name="id" value={a.id} />
                            {campos(a)}
                            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="activo" defaultChecked={a.activo} /> Activo</label>
                            <div><Enviar variante="secundario">Guardar</Enviar></div>
                          </form>
                        </details>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </TablaApilada>
        )}
      </Panel>
    </>
  );
}
