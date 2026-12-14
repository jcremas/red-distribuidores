import { sesion } from '@/lib/auth';
import { CANALES, et, fecha, numero, pesos } from '@/lib/format';
import { Aviso, Badge, Campo, Card, Filtros, PageHeader, Tabla, Vacio } from '@/components/ui';
import { Enviar, ExportarCSV } from '@/components/client';
import { guardarCliente } from '../acciones';

export default async function Clientes({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; d?: string; canal?: string; q?: string }> }) {
  const sp = await searchParams;
  const { supabase, interno } = await sesion();
  let q = supabase.from('clientes').select('*, distribuidores(razon_social)').order('razon_social');
  if (sp.d) q = q.eq('distribuidor_id', sp.d);
  if (sp.canal) q = q.eq('canal', sp.canal);
  if (sp.q) q = q.ilike('razon_social', `%${sp.q}%`);
  const desde = new Date(Date.now() - 90 * 86400000).toISOString().slice(0, 10);
  const [{ data: clientes }, { data: ds }, { data: ventas }] = await Promise.all([
    q,
    supabase.from('distribuidores').select('id,razon_social').order('razon_social'),
    supabase.from('ventas').select('cliente_id, fecha, venta_items(cantidad, precio_venta)').eq('anulada', false).gte('fecha', desde).not('cliente_id', 'is', null),
  ]);
  type V = { cliente_id: string; fecha: string; venta_items: { cantidad: number; precio_venta: number | null }[] };
  const stats = (id: string) => {
    const vs = ((ventas ?? []) as V[]).filter((v) => v.cliente_id === id);
    return {
      unidades: vs.reduce((s, v) => s + v.venta_items.reduce((a, i) => a + i.cantidad, 0), 0),
      importe: vs.reduce((s, v) => s + v.venta_items.reduce((a, i) => a + i.cantidad * Number(i.precio_venta ?? 0), 0), 0),
      ultima: vs.map((v) => v.fecha).sort().at(-1) ?? null,
    };
  };
  const filas = (clientes ?? []).map((c) => ({ ...c, ...stats(c.id) })).sort((a, b) => b.unidades - a.unidades);

  return (
    <>
      <PageHeader
        titulo={interno ? 'Clientes de la red' : 'Mis clientes'}
        sub={interno ? 'Vinotecas, restaurantes y comercios que atiende cada distribuidor' : 'Los comercios a los que les vendés'}
        acciones={<ExportarCSV nombre="clientes" filas={filas.map((c) => ({ Cliente: c.razon_social, CUIT: c.cuit ?? '', Canal: et(c.canal), Localidad: c.localidad ?? '', Distribuidor: c.distribuidores?.razon_social, Contacto: c.contacto ?? '', Telefono: c.telefono ?? '', Email: c.email ?? '', Origen: c.origen, 'Unidades 90d': c.unidades }))} />}
      />
      <Aviso sp={sp} />
      <Filtros>
        {interno && (
          <select name="d" defaultValue={sp.d ?? ''} className="input">
            <option value="">Todos los distribuidores</option>
            {ds?.map((d) => <option key={d.id} value={d.id}>{d.razon_social}</option>)}
          </select>
        )}
        <select name="canal" defaultValue={sp.canal ?? ''} className="input">
          <option value="">Todos los canales</option>
          {CANALES.map((c) => <option key={c} value={c}>{et(c)}</option>)}
        </select>
        <input name="q" defaultValue={sp.q} placeholder="Buscar…" className="input" />
        <button className="btn-sec">Filtrar</button>
      </Filtros>
      <Card>
        <Tabla>
          <thead><tr><th>Cliente</th><th>Canal</th><th>Localidad</th>{interno && <th>Distribuidor</th>}<th>Contacto</th><th className="num">Unid. 90d</th><th className="num">Compras 90d</th><th>Última compra</th><th></th></tr></thead>
          <tbody>
            {filas.map((c) => (
              <tr key={c.id} className={c.activo ? '' : 'opacity-50'}>
                <td>{c.razon_social}<div className="text-xs text-neutral-400">{c.cuit}</div></td>
                <td>{et(c.canal)}</td>
                <td>{c.localidad}</td>
                {interno && <td>{c.distribuidores?.razon_social}</td>}
                <td className="text-xs">{c.contacto}<div className="text-neutral-400">{c.telefono} {c.email}</div></td>
                <td className="num">{numero(c.unidades)}</td>
                <td className="num">{pesos(c.importe)}</td>
                <td className={c.ultima ? '' : 'text-amber-700'}>{c.ultima ? fecha(c.ultima) : 'Sin compras'}</td>
                <td>{c.origen === 'referido' && <Badge tono="vino">Referido</Badge>}</td>
              </tr>
            ))}
          </tbody>
        </Tabla>
        {!filas.length && <Vacio>No hay clientes cargados.</Vacio>}
      </Card>
      <Card titulo="Nuevo cliente" className="mt-6">
        <form action={guardarCliente} className="space-y-3">
          <div className="grid-form">
            {interno ? (
              <Campo label="Distribuidor *">
                <select name="distribuidor_id" required defaultValue={sp.d ?? ''} className="input w-full">
                  <option value="">Elegí…</option>
                  {ds?.map((d) => <option key={d.id} value={d.id}>{d.razon_social}</option>)}
                </select>
              </Campo>
            ) : (
              <input type="hidden" name="distribuidor_id" value={ds?.[0]?.id ?? ''} />
            )}
            <Campo label="Razón social *"><input name="razon_social" required className="input w-full" /></Campo>
            <Campo label="Nombre de fantasía"><input name="nombre_fantasia" className="input w-full" /></Campo>
            <Campo label="CUIT"><input name="cuit" className="input w-full" /></Campo>
            <Campo label="Canal"><select name="canal" className="input w-full">{CANALES.map((c) => <option key={c} value={c}>{et(c)}</option>)}</select></Campo>
            <Campo label="Provincia"><input name="provincia" className="input w-full" /></Campo>
            <Campo label="Localidad"><input name="localidad" className="input w-full" /></Campo>
            <Campo label="Dirección"><input name="direccion" className="input w-full" /></Campo>
            <Campo label="Contacto"><input name="contacto" className="input w-full" /></Campo>
            <Campo label="Teléfono"><input name="telefono" className="input w-full" /></Campo>
            <Campo label="Email"><input name="email" type="email" className="input w-full" /></Campo>
          </div>
          <Enviar>Agregar cliente</Enviar>
        </form>
      </Card>
    </>
  );
}
