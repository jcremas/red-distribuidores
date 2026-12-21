import Link from 'next/link';
import { sesionBodega } from '@/lib/auth';
import { et, fecha, litros, numero } from '@/lib/format';
import { Aviso, Badge, BotonLink, Card, PageHeader, Tabla, Vacio } from '@/components/ui';

export default async function Embotellados({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; estado?: string }> }) {
  const sp = await searchParams;
  const { supabase, interno } = await sesionBodega();
  const estado = sp.estado ?? 'activos';
  let q = supabase.from('v_embotellados').select('*').order('created_at', { ascending: false }).limit(300);
  if (estado === 'activos') q = q.neq('estado', 'anulado');
  else if (estado !== 'todos') q = q.eq('estado', estado);
  const { data } = await q;
  const lista = data ?? [];

  return (
    <>
      <PageHeader
        titulo="Embotellado"
        sub="Une el vino de la bodega con el producto de la Red: al registrarlo salen los litros de las vasijas, se descuentan botellas, tapones y etiquetas, y entran las botellas al depósito. Cada embotellado tiene su lote de botella para seguirlo hasta la uva."
        acciones={interno ? <BotonLink href="/bodega/embotellados/nuevo">Planificar embotellado</BotonLink> : undefined}
      />
      <Aviso sp={sp} />
      <form className="mb-3 flex flex-wrap items-end gap-2 text-sm">
        <select name="estado" defaultValue={estado} className="input">
          <option value="activos">Planificados y embotellados</option>
          <option value="planificado">Planificados</option>
          <option value="embotellado">Embotellados</option>
          <option value="anulado">Anulados</option>
          <option value="todos">Todos</option>
        </select>
        <button className="btn-sec">Filtrar</button>
      </form>
      <Card>
        {!lista.length ? (
          <Vacio>{interno ? 'Todavía no hay embotellados. Planificá el primero desde un lote listo para embotellar.' : 'Todavía no hay embotellados.'}</Vacio>
        ) : (
          <Tabla>
            <thead>
              <tr>
                <th>Lote de botella</th><th>Fecha</th><th>Lote de vino</th><th>Producto</th>
                <th className="text-right">Botellas</th><th className="text-right">Litros</th><th className="text-right">Merma</th>
                <th>Depósito</th><th>Estado</th>
              </tr>
            </thead>
            <tbody>
              {lista.map((e) => (
                <tr key={e.id} className={e.estado === 'anulado' ? 'text-neutral-400' : ''}>
                  <td className="whitespace-nowrap">
                    <Link href={`/bodega/embotellados/${e.id}`} className="link font-medium">{e.codigo}</Link>
                    {e.lote_etiqueta && <div className="text-xs text-neutral-500">Etiqueta: {e.lote_etiqueta}</div>}
                  </td>
                  <td className="whitespace-nowrap">{fecha(e.fecha ?? e.fecha_plan)}{!e.fecha && <div className="text-xs text-neutral-500">previsto</div>}</td>
                  <td className="whitespace-nowrap"><Link href={`/bodega/lotes/${e.lote_id}`} className="link">{e.lote_codigo}</Link>{e.lote_nombre && <div className="text-xs text-neutral-500">{e.lote_nombre}</div>}</td>
                  <td>{e.producto_nombre}<div className="text-xs text-neutral-500">{e.formato_ml} ml</div></td>
                  <td className="whitespace-nowrap text-right tabular-nums">{numero(e.botellas ?? e.botellas_plan)}{!e.botellas && <div className="text-xs text-neutral-500">previstas</div>}</td>
                  <td className="whitespace-nowrap text-right tabular-nums">{litros(e.litros_usados ?? e.litros_vasijas)}</td>
                  <td className="whitespace-nowrap text-right tabular-nums">{e.merma_l != null ? litros(e.merma_l) : '—'}</td>
                  <td>{e.deposito_nombre}</td>
                  <td><Badge estado={e.estado}>{et(e.estado)}</Badge></td>
                </tr>
              ))}
            </tbody>
          </Tabla>
        )}
      </Card>
    </>
  );
}
