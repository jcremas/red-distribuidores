import Link from 'next/link';
import { traerTodo } from '@/lib/traer-todo';
import { redirect } from 'next/navigation';
import { sesion } from '@/lib/auth';
import { Aviso, Vacio } from '@/components/ui';
import { Enviar } from '@/components/client';
import { crearListaCliente, guardarModeloLista } from '../acciones';
import { Encabezado, Panel } from '@/components/svi/pagina';
import { Insignia } from '@/components/svi/insignias';
import { TablaApilada } from '@/components/svi/tabla-apilada';
import { FormFiltros } from '@/components/svi/lista';
import { Campo } from '@/components/svi/hoja';

export default async function ListasClientes({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; d?: string }> }) {
  const sp = await searchParams;
  const { supabase, interno, esDistribuidor, esDirecto } = await sesion();
  if (!interno && (!esDistribuidor || esDirecto)) redirect('/');

  let q = supabase.from('listas_cliente').select('*, distribuidores(razon_social)').order('nombre');
  if (sp.d) q = q.eq('distribuidor_id', sp.d);
  const [{ data: listas }, { data: ds }, { data: items }, { data: clientes }, { data: modelos }] = await Promise.all([
    q,
    interno ? supabase.from('distribuidores').select('id,razon_social').eq('tipo', 'distribuidor').eq('activo', true).order('razon_social') : Promise.resolve({ data: [] }),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    traerTodo<any>(() => supabase.from('lista_cliente_items').select('lista_id').order('lista_id').order('producto_id')).then((data) => ({ data })),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    traerTodo<any>(() => supabase.from('clientes').select('lista_cliente_id').not('lista_cliente_id', 'is', null).order('id')).then((data) => ({ data })),
    supabase.from('modelos_lista_cliente').select('*').order('nombre'),
  ]);
  const M = modelos ?? [];
  const Ma = M.filter((m) => m.activo);
  const reglaModelo = (m: { base: string; pct: number; redondeo: number }) =>
    `${m.base === 'publico' ? 'Sugerido público' : 'Sugerido mayorista'} ${Number(m.pct) >= 0 ? '+' : ''}${Number(m.pct)}%, redondeo $${Number(m.redondeo)}`;
  const cant = (id: string) => (items ?? []).filter((i) => i.lista_id === id).length;
  const usan = (id: string) => (clientes ?? []).filter((c) => c.lista_cliente_id === id).length;
  const L = (listas ?? []).sort((a, b) => (a.distribuidores?.razon_social ?? '').localeCompare(b.distribuidores?.razon_social ?? '') || a.nombre.localeCompare(b.nombre));

  return (
    <>
      <Encabezado sobre={interno ? 'Administración · Configuración' : 'Comercial'}
        titulo="Listas para clientes"
        bajada={
          interno
            ? 'Cada distribuidor tiene sus listas por tipo de cliente (vinotecas, supermercados, restaurantes…). Las pueden editar la bodega y el distribuidor; cada cambio queda en el historial.'
            : 'Tus listas por tipo de cliente (vinotecas, supermercados, restaurantes…). Asignale una a cada cliente: su pedido arranca con esos precios. Cada cambio queda en el historial.'
        }
      />
      <Aviso sp={sp} />
      {interno && (
        <FormFiltros>
          <Link href="/listas-clientes" className={!sp.d ? 'font-semibold' : 'link'}>Todos los distribuidores</Link>
          {ds?.map((d) => <Link key={d.id} href={`?d=${d.id}`} className={sp.d === d.id ? 'font-semibold' : 'link'}>{d.razon_social}</Link>)}
        </FormFiltros>
      )}
      <Panel>
        <TablaApilada>
          <thead><tr>{interno && <th>Distribuidor</th>}<th>Lista</th><th className="num">Productos</th><th className="num">Clientes</th><th></th></tr></thead>
          <tbody>
            {L.map((l) => (
              <tr key={l.id}>
                {interno && <td>{l.distribuidores?.razon_social}</td>}
                <td><Link className="link" href={`/listas-clientes/${l.id}`}>{l.nombre}</Link> {!l.activa && <Insignia>Inactiva</Insignia>}{l.notas && <div className="text-xs text-muted-foreground">{l.notas}</div>}</td>
                <td className="num">{cant(l.id)}</td>
                <td className="num">{usan(l.id) || '—'}</td>
                <td><Link className="link text-xs" href={`/listas-clientes/${l.id}`}>Ver y editar</Link></td>
              </tr>
            ))}
          </tbody>
        </TablaApilada>
        {!L.length && <Vacio>Todavía no hay listas para clientes.</Vacio>}
      </Panel>

      <Panel titulo="Nueva lista" className="mt-6">
        <form action={crearListaCliente} className="flex flex-wrap items-end gap-3">
          {interno && (
            <Campo etiqueta="Distribuidor *">
              <select name="distribuidor_id" required defaultValue={sp.d ?? ''} className="input w-56">
                <option value="">— Elegí —</option>
                {ds?.map((d) => <option key={d.id} value={d.id}>{d.razon_social}</option>)}
              </select>
            </Campo>
          )}
          <Campo etiqueta="Nombre *"><input name="nombre" required className="input w-56" placeholder="Vinotecas" /></Campo>
          <Campo etiqueta="Arrancar con">
            <select name="base" defaultValue={Ma[0] ? `modelo:${Ma[0].id}` : 'mayorista'} className="input w-72">
              {Ma.map((m) => <option key={m.id} value={`modelo:${m.id}`}>Modelo {m.nombre} ({reglaModelo(m)})</option>)}
              <option value="mayorista">El sugerido mayorista de la bodega</option>
              <option value="">Vacía (cargo los precios a mano)</option>
              {L.filter((l) => !sp.d || l.distribuidor_id === sp.d).map((l) => (
                <option key={l.id} value={l.id}>Copia de {l.nombre}{interno ? ` (${l.distribuidores?.razon_social})` : ''}</option>
              ))}
            </select>
          </Campo>
          <Campo etiqueta="Ajuste %" ayuda="Sobre la base (no aplica a modelos)"><input name="pct" type="number" step="0.1" defaultValue={0} className="input w-24" /></Campo>
          <Campo etiqueta="Notas"><input name="notas" className="input w-56" placeholder="Supermercados de barrio" /></Campo>
          <Enviar>Crear lista</Enviar>
        </form>
      </Panel>

      <Panel titulo="Modelos de la bodega" className="mt-6">
        <div className="p-4">
          <p className="mb-3 text-sm text-muted-foreground">
            {interno
              ? 'Reglas para armar listas rápido y con el mismo criterio en toda la red (p. ej. Vinotecas = sugerido mayorista +5%). Cada distribuidor crea su lista desde un modelo y después la ajusta; si cambia la lista de la bodega, vuelve a aplicar el modelo desde la lista.'
              : 'Criterios que propone la bodega. Elegí uno en "Arrancar con" al crear una lista; después podés ajustar los precios a mano o volver a aplicarlo desde la lista.'}
          </p>
          {interno ? (
            <TablaApilada>
              <thead><tr><th>Nombre · Base · Ajuste % · Redondeo $ · Descripción</th></tr></thead>
              <tbody>
                {M.map((m) => (
                  <tr key={m.id}>
                    <td className="p-0">
                      <form action={guardarModeloLista} className="flex flex-wrap items-center gap-2 px-2 py-1">
                        <input type="hidden" name="id" value={m.id} />
                        <input name="nombre" defaultValue={m.nombre} required className="input w-40" />
                        <select name="base" defaultValue={m.base} className="input w-44"><option value="mayorista">Sugerido mayorista</option><option value="publico">Sugerido público</option></select>
                        <input name="pct" type="number" step="0.1" defaultValue={m.pct} className="input w-24" aria-label="Ajuste %" />
                        <input name="redondeo" type="number" step="0.01" min="0.01" defaultValue={m.redondeo} className="input w-24" aria-label="Redondeo $" />
                        <input name="descripcion" defaultValue={m.descripcion ?? ''} className="input w-56" placeholder="Para qué clientes" />
                        <label className="flex items-center gap-1 text-sm"><input type="checkbox" name="activo" defaultChecked={m.activo} /> Activo</label>
                        <Enviar variante="secundario">Guardar</Enviar>
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </TablaApilada>
          ) : (
            <ul className="space-y-1 text-sm">
              {Ma.map((m) => <li key={m.id}><b>{m.nombre}</b>: {reglaModelo(m)}{m.descripcion && <span className="text-muted-foreground"> · {m.descripcion}</span>}</li>)}
              {!Ma.length && <li className="text-muted-foreground">La bodega todavía no cargó modelos.</li>}
            </ul>
          )}
          {interno && !M.length && <Vacio>Todavía no hay modelos.</Vacio>}
          {interno && (
            <form action={guardarModeloLista} className="mt-4 flex flex-wrap items-end gap-3 border-t border-border pt-4">
              <Campo etiqueta="Nuevo modelo *"><input name="nombre" required className="input w-40" placeholder="Vinotecas" /></Campo>
              <Campo etiqueta="Base">
                <select name="base" defaultValue="mayorista" className="input w-44"><option value="mayorista">Sugerido mayorista</option><option value="publico">Sugerido público</option></select>
              </Campo>
              <Campo etiqueta="Ajuste %" ayuda="Negativo para bajar"><input name="pct" type="number" step="0.1" defaultValue={0} className="input w-24" /></Campo>
              <Campo etiqueta="Redondeo $"><input name="redondeo" type="number" step="0.01" min="0.01" defaultValue={10} className="input w-24" /></Campo>
              <Campo etiqueta="Descripción"><input name="descripcion" className="input w-56" placeholder="Vinotecas de barrio" /></Campo>
              <Enviar>Crear modelo</Enviar>
            </form>
          )}
        </div>
      </Panel>
    </>
  );
}
