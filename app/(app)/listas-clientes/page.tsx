import Link from 'next/link';
import { redirect } from 'next/navigation';
import { sesion } from '@/lib/auth';
import { Aviso, Badge, Campo, Card, Filtros, PageHeader, Tabla, Vacio } from '@/components/ui';
import { Enviar } from '@/components/client';
import { crearListaCliente } from '../acciones';

export default async function ListasClientes({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; d?: string }> }) {
  const sp = await searchParams;
  const { supabase, interno, esDistribuidor, esDirecto } = await sesion();
  if (!interno && (!esDistribuidor || esDirecto)) redirect('/');

  let q = supabase.from('listas_cliente').select('*, distribuidores(razon_social)').order('nombre');
  if (sp.d) q = q.eq('distribuidor_id', sp.d);
  const [{ data: listas }, { data: ds }, { data: items }, { data: clientes }] = await Promise.all([
    q,
    interno ? supabase.from('distribuidores').select('id,razon_social').eq('tipo', 'distribuidor').eq('activo', true).order('razon_social') : Promise.resolve({ data: [] }),
    supabase.from('lista_cliente_items').select('lista_id'),
    supabase.from('clientes').select('lista_cliente_id').not('lista_cliente_id', 'is', null),
  ]);
  const cant = (id: string) => (items ?? []).filter((i) => i.lista_id === id).length;
  const usan = (id: string) => (clientes ?? []).filter((c) => c.lista_cliente_id === id).length;
  const L = (listas ?? []).sort((a, b) => (a.distribuidores?.razon_social ?? '').localeCompare(b.distribuidores?.razon_social ?? '') || a.nombre.localeCompare(b.nombre));

  return (
    <>
      <PageHeader
        titulo="Listas de precios para clientes"
        sub={
          interno
            ? 'Cada distribuidor tiene sus listas por tipo de cliente (vinotecas, supermercados, restaurantes…). Las pueden editar la bodega y el distribuidor; cada cambio queda en el historial.'
            : 'Tus listas por tipo de cliente (vinotecas, supermercados, restaurantes…). Asignale una a cada cliente: su pedido arranca con esos precios. Cada cambio queda en el historial.'
        }
      />
      <Aviso sp={sp} />
      {interno && (
        <Filtros>
          <Link href="/listas-clientes" className={!sp.d ? 'font-semibold' : 'link'}>Todos los distribuidores</Link>
          {ds?.map((d) => <Link key={d.id} href={`?d=${d.id}`} className={sp.d === d.id ? 'font-semibold' : 'link'}>{d.razon_social}</Link>)}
        </Filtros>
      )}
      <Card>
        <Tabla>
          <thead><tr>{interno && <th>Distribuidor</th>}<th>Lista</th><th className="num">Productos</th><th className="num">Clientes</th><th></th></tr></thead>
          <tbody>
            {L.map((l) => (
              <tr key={l.id}>
                {interno && <td>{l.distribuidores?.razon_social}</td>}
                <td><Link className="link" href={`/listas-clientes/${l.id}`}>{l.nombre}</Link> {!l.activa && <Badge>Inactiva</Badge>}{l.notas && <div className="text-xs text-neutral-400">{l.notas}</div>}</td>
                <td className="num">{cant(l.id)}</td>
                <td className="num">{usan(l.id) || '—'}</td>
                <td><Link className="link text-xs" href={`/listas-clientes/${l.id}`}>Ver y editar</Link></td>
              </tr>
            ))}
          </tbody>
        </Tabla>
        {!L.length && <Vacio>Todavía no hay listas para clientes.</Vacio>}
      </Card>

      <Card titulo="Nueva lista" className="mt-6">
        <form action={crearListaCliente} className="flex flex-wrap items-end gap-3">
          {interno && (
            <Campo label="Distribuidor *">
              <select name="distribuidor_id" required defaultValue={sp.d ?? ''} className="input w-56">
                <option value="">— Elegí —</option>
                {ds?.map((d) => <option key={d.id} value={d.id}>{d.razon_social}</option>)}
              </select>
            </Campo>
          )}
          <Campo label="Nombre *"><input name="nombre" required className="input w-56" placeholder="Vinotecas" /></Campo>
          <Campo label="Arrancar con">
            <select name="base" defaultValue="mayorista" className="input w-64">
              <option value="mayorista">El sugerido mayorista de la bodega</option>
              <option value="">Vacía (cargo los precios a mano)</option>
              {L.filter((l) => !sp.d || l.distribuidor_id === sp.d).map((l) => (
                <option key={l.id} value={l.id}>Copia de {l.nombre}{interno ? ` (${l.distribuidores?.razon_social})` : ''}</option>
              ))}
            </select>
          </Campo>
          <Campo label="Ajuste %" ayuda="Sobre la base; negativo para bajar"><input name="pct" type="number" step="0.1" defaultValue={0} className="input w-24" /></Campo>
          <Campo label="Notas"><input name="notas" className="input w-56" placeholder="Supermercados de barrio" /></Campo>
          <Enviar>Crear lista</Enviar>
        </form>
      </Card>
    </>
  );
}
