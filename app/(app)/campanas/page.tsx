import { sesion } from '@/lib/auth';
import { traerTodo } from '@/lib/traer-todo';
import { et, fecha, hoy, nf } from '@/lib/format';
import { Aviso, Vacio } from '@/components/ui';
import { Enviar } from '@/components/client';
import { activarCampana, crearCampana } from '../acciones';
import { Encabezado, Panel } from '@/components/svi/pagina';
import { tonoDeColor } from '@/components/svi/tonos';
import { Insignia } from '@/components/svi/insignias';
import { TablaApilada } from '@/components/svi/tabla-apilada';
import { Campo } from '@/components/svi/hoja';

export default async function Campanas({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const sp = await searchParams;
  const { supabase, interno, esDirecto } = await sesion();
  let qc = supabase.from('campanas').select('*, campana_productos(productos(nombre)), campana_distribuidores(distribuidores(razon_social))').order('hasta', { ascending: false });
  // El revendedor directo solo ve las campañas que se le aplican; el distribuidor ve también las de sus clientes
  if (esDirecto) qc = qc.eq('audiencia', 'distribuidores');
  const [{ data: cs }, { data: productos }, { data: ds }, { data: uso }] = await Promise.all([
    qc,
    supabase.from('productos').select('id,nombre').eq('activo', true).order('nombre'),
    interno ? supabase.from('distribuidores').select('id,razon_social').eq('activo', true).order('razon_social') : Promise.resolve({ data: [] }),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    interno ? traerTodo<any>(() => supabase.from('pedido_items').select('campana_id, cantidad, subtotal, precio_lista, pedidos!inner(estado)').not('campana_id', 'is', null).eq('pedidos.estado', 'entregado').order('id')).then((data) => ({ data })) : Promise.resolve({ data: [] }),
  ]);
  const h = hoy();
  const resultado = (id: string) => {
    const it = (uso ?? []).filter((u: { campana_id: string }) => u.campana_id === id) as { cantidad: number; subtotal: number; precio_lista: number }[];
    return { unidades: it.reduce((s, i) => s + i.cantidad, 0), descuento: it.reduce((s, i) => s + (i.cantidad * i.precio_lista - i.subtotal), 0) };
  };

  return (
    <>
      <Encabezado sobre={interno ? 'Red · Ventas' : 'Comercial'} titulo={interno ? 'Campañas' : 'Campañas vigentes'} bajada="Las campañas para distribuidores se aplican solas en cada pedido que cumpla las condiciones. Las promociones para clientes de la red se muestran en el portal de clientes y las da el distribuidor al venderles." />
      <Aviso sp={sp} />
      <Panel>
        <TablaApilada>
          <thead><tr><th>Campaña</th><th>Para</th><th>Beneficio</th><th>Vigencia</th><th>Productos</th>{interno && <th>Distribuidores</th>}{interno && <th className="num">Unid. vendidas</th>}<th>Estado</th></tr></thead>
          <tbody>
            {cs?.map((c) => {
              const vigente = c.activa && c.desde <= h && c.hasta >= h;
              const r = resultado(c.id);
              return (
                <tr key={c.id}>
                  <td>{c.nombre}<div className="max-w-xs whitespace-normal text-xs text-muted-foreground">{c.descripcion}</div></td>
                  <td>{c.audiencia === 'clientes_red' ? <Insignia tono="vino">Clientes de la red</Insignia> : <Insignia tono="neutro">Distribuidores</Insignia>}</td>
                  <td>
                    {c.tipo === 'porcentaje' ? `${c.descuento_pct}% off` : `${c.compra_unidades} + ${c.bonifica_unidades} sin cargo (pide ${c.compra_unidades + c.bonifica_unidades}, paga ${c.compra_unidades})`}
                    {c.minimo_unidades > 0 && <div className="text-xs text-muted-foreground">mín. {c.minimo_unidades} u. por producto</div>}
                  </td>
                  <td>{fecha(c.desde)} → {fecha(c.hasta)}</td>
                  <td className="max-w-xs whitespace-normal text-xs">{c.todos_productos ? 'Todos' : c.campana_productos.map((x: { productos: { nombre: string } }) => x.productos.nombre).join(', ')}</td>
                  {interno && <td className="max-w-xs whitespace-normal text-xs">{c.todos_distribuidores ? 'Todos' : c.campana_distribuidores.map((x: { distribuidores: { razon_social: string } }) => x.distribuidores.razon_social).join(', ')}</td>}
                  {interno && <td className="num">{r.unidades}<div className="text-xs text-muted-foreground">{r.descuento ? `desc. $${nf(Math.round(r.descuento))}` : ''}</div></td>}
                  <td>
                    <Insignia tono={tonoDeColor(vigente ? 'verde' : 'gris')}>{vigente ? 'Vigente' : c.activa ? (c.desde > h ? 'Programada' : 'Vencida') : 'Pausada'}</Insignia>
                    {interno && (
                      <form action={activarCampana} className="mt-1">
                        <input type="hidden" name="id" value={c.id} />
                        <input type="hidden" name="activa" value={String(!c.activa)} />
                        <button className="text-xs text-muted-foreground hover:underline">{c.activa ? 'Pausar' : 'Activar'}</button>
                      </form>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </TablaApilada>
        {!cs?.length && <Vacio>No hay campañas.</Vacio>}
      </Panel>

      {interno && (
        <Panel titulo="Nueva campaña" className="mt-6">
          <form action={crearCampana} className="space-y-4">
            <div className="grid-form">
              <Campo etiqueta="Nombre *"><input name="nombre" required className="input w-full" placeholder="Día del Malbec" /></Campo>
              <Campo etiqueta="Descripción"><input name="descripcion" className="input w-full" /></Campo>
              <Campo etiqueta="Para" ayuda="Clientes de la red: se ve en el portal de clientes (vinotecas de cada distribuidor) y NO descuenta en los pedidos a la bodega">
                <select name="audiencia" className="input w-full">
                  <option value="distribuidores">Distribuidores y revendedores directos (se aplica en sus pedidos)</option>
                  <option value="clientes_red">Clientes de la red (informativa, en el portal de clientes)</option>
                </select>
              </Campo>
              <Campo etiqueta="Tipo">
                <select name="tipo" className="input w-full">
                  <option value="porcentaje">{et('porcentaje')}</option>
                  <option value="bonificacion">Bonificación N + M (ej. 11 + 1: pide 12, paga 11)</option>
                </select>
              </Campo>
              <Campo etiqueta="% de descuento *" ayuda="Obligatorio si el tipo es % descuento"><input name="descuento_pct" type="number" step="0.5" min={0} max={100} className="input w-full" /></Campo>
              <Campo etiqueta="N (unidades que paga)" ayuda="Obligatorio si es bonificación. En 11 + 1, N = 11"><input name="compra_unidades" type="number" min={1} className="input w-full" placeholder="11" /></Campo>
              <Campo etiqueta="M (sin cargo)" ayuda="El pedido mínimo es N + M (en 11 + 1, 12 unidades)"><input name="bonifica_unidades" type="number" min={1} className="input w-full" placeholder="1" /></Campo>
              <Campo etiqueta="Mínimo de unidades por producto"><input name="minimo_unidades" type="number" min={0} defaultValue={0} className="input w-full" /></Campo>
              <Campo etiqueta="Desde *"><input type="date" name="desde" required defaultValue={h} className="input w-full" /></Campo>
              <Campo etiqueta="Hasta *"><input type="date" name="hasta" required className="input w-full" /></Campo>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <fieldset>
                <legend className="mb-1 text-xs font-medium text-muted-foreground">Productos (ninguno marcado = todos)</legend>
                <div className="grid max-h-48 grid-cols-1 gap-1 overflow-y-auto rounded-lg border border-border p-2 text-sm sm:grid-cols-2">
                  {productos?.map((p) => <label key={p.id} className="flex items-center gap-2"><input type="checkbox" name="productos" value={p.id} /> {p.nombre}</label>)}
                </div>
              </fieldset>
              <fieldset>
                <legend className="mb-1 text-xs font-medium text-muted-foreground">¿Para qué distribuidores? (en promos para clientes: los clientes de esos distribuidores)</legend>
                <div className="mb-2 flex flex-wrap gap-4 text-sm">
                  <label className="flex items-center gap-2"><input type="radio" name="alcance" value="todos" defaultChecked /> Todos los distribuidores</label>
                  <label className="flex items-center gap-2"><input type="radio" name="alcance" value="algunos" /> Solo los que marque abajo</label>
                </div>
                <div className="grid max-h-48 grid-cols-1 gap-1 overflow-y-auto rounded-lg border border-border p-2 text-sm">
                  {ds?.map((d) => <label key={d.id} className="flex items-center gap-2"><input type="checkbox" name="distribuidores" value={d.id} /> {d.razon_social}</label>)}
                </div>
              </fieldset>
            </div>
            <Enviar>Crear campaña</Enviar>
          </form>
        </Panel>
      )}
    </>
  );
}
