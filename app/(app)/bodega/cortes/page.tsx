import Link from 'next/link';
import { sesionBodega } from '@/lib/auth';
import { et, fecha, litros } from '@/lib/format';
import { Aviso, Badge, BotonLink, Card, PageHeader, Tabla, Vacio } from '@/components/ui';

export default async function Cortes({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; estado?: string }> }) {
  const sp = await searchParams;
  const { supabase, enologo } = await sesionBodega();
  const estado = sp.estado ?? 'activos';
  let q = supabase.from('v_cortes').select('*').order('created_at', { ascending: false }).limit(300);
  if (estado === 'activos') q = q.in('estado', ['borrador', 'aprobado']);
  else if (estado !== 'todos') q = q.eq('estado', estado);
  const { data } = await q;
  const lista = data ?? [];

  return (
    <>
      <PageHeader
        titulo="Cortes"
        sub="Planificá un corte antes de hacerlo: la composición que resulta, el análisis estimado, lo que se puede poner en la etiqueta y los controles. El optimizador sugiere proporciones para llegar a un objetivo. El borrador no reserva vino; lo aprueba el jefe de enología (ahí se reservan los litros) y después se ejecuta."
        acciones={enologo ? <BotonLink href="/bodega/cortes/nuevo">Planificar corte</BotonLink> : undefined}
      />
      <Aviso sp={sp} />
      <form className="mb-3 flex flex-wrap items-end gap-2 text-sm">
        <select name="estado" defaultValue={estado} className="input">
          <option value="activos">Borradores y aprobados</option>
          <option value="borrador">Borradores</option>
          <option value="aprobado">Aprobados (por ejecutar)</option>
          <option value="ejecutado">Ejecutados</option>
          <option value="descartado">Descartados</option>
          <option value="todos">Todos</option>
        </select>
        <button className="btn-sec">Filtrar</button>
      </form>
      <Card>
        {!lista.length ? <Vacio>No hay cortes {estado === 'activos' ? 'en curso' : 'con ese estado'}.</Vacio> : (
          <Tabla>
            <thead>
              <tr><th>Corte</th><th>Lotes</th><th className="text-right">Litros</th><th>Prueba</th><th>Lote resultante</th><th>Planificó</th><th>Estado</th></tr>
            </thead>
            <tbody>
              {lista.map((c) => (
                <tr key={c.id} className={c.estado === 'descartado' ? 'text-neutral-400' : ''}>
                  <td className="whitespace-nowrap">
                    <Link href={`/bodega/cortes/${c.id}`} className="link font-medium">{c.codigo}</Link>
                    {c.nombre && <div className="text-xs text-neutral-500">{c.nombre}</div>}
                  </td>
                  <td className="text-xs">{c.lotes_codigos ?? '—'}</td>
                  <td className="whitespace-nowrap text-right tabular-nums">{litros(c.litros)}</td>
                  <td className="whitespace-nowrap text-xs">{c.prueba_fecha ? `${fecha(c.prueba_fecha)}${c.prueba_puntaje != null ? ` · ${c.prueba_puntaje} pts` : ''}` : '—'}</td>
                  <td className="whitespace-nowrap">{c.lote_id && c.estado !== 'descartado' ? <Link href={`/bodega/lotes/${c.lote_id}`} className="link">{c.lote_codigo}</Link> : '—'}</td>
                  <td className="whitespace-nowrap text-xs">{c.creado_por_nombre ?? '—'}<div className="text-neutral-500">{fecha(c.created_at)}</div></td>
                  <td><Badge estado={c.estado}>{et(c.estado)}</Badge></td>
                </tr>
              ))}
            </tbody>
          </Tabla>
        )}
      </Card>
    </>
  );
}
