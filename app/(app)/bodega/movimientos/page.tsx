import { sesionBodega } from '@/lib/auth';
import { et, fecha, litros, TIPOS_MOV_VINO } from '@/lib/format';
import { Aviso, Badge, BotonLink, Campo, Card, Filtros, PageHeader, Tabla, Vacio } from '@/components/ui';
import { Enviar, ExportarCSV } from '@/components/client';
import { anularMovimientoVino, confirmarMovimientoVino } from '../acciones';

type Sp = { ok?: string; error?: string; estado?: string; tipo?: string; n?: string; desde?: string; hasta?: string };

export default async function Movimientos({ searchParams }: { searchParams: Promise<Sp> }) {
  const sp = await searchParams;
  const { supabase, enologo, operaBodega, perfil } = await sesionBodega();
  let q = supabase.from('v_movimientos_vino').select('*').order('numero', { ascending: false }).limit(300);
  if (sp.estado === 'anulado') q = q.or('estado.eq.anulado,anulado_por_mov.not.is.null');
  else if (sp.estado) q = q.eq('estado', sp.estado);
  if (sp.tipo && TIPOS_MOV_VINO.concat('cambio_dueno', 'anulacion').includes(sp.tipo)) q = q.eq('tipo', sp.tipo);
  if (sp.n && /^\d+$/.test(sp.n)) q = q.eq('numero', Number(sp.n));
  if (sp.desde) q = q.gte('fecha_efecto', sp.desde);
  if (sp.hasta) q = q.lte('fecha_efecto', sp.hasta);
  const [{ data: movs }, { data: pend }] = await Promise.all([
    q,
    supabase.from('v_movimientos_vino').select('*').eq('estado', 'pendiente').order('numero'),
  ]);
  const ruta = '/bodega/movimientos';

  return (
    <>
      <PageHeader
        titulo="Movimientos de vino"
        sub="Todo lo que le pasa al vino queda registrado acá. Lo confirmado no se borra: se anula con un contramovimiento."
        acciones={
          <>
            {operaBodega && <BotonLink href="/bodega/movimientos/nuevo">Registrar movimiento</BotonLink>}
            <ExportarCSV nombre="movimientos-vino" filas={(movs ?? []).map((m) => ({ Numero: m.numero, Fecha: m.fecha_efecto, Tipo: et(m.tipo), Estado: m.anulado_por_mov ? 'Anulado' : et(m.estado), Lotes: m.lotes ?? '', Detalle: m.resumen ?? '', Motivo: m.motivo ?? '', Por: m.creado_por_nombre ?? '' }))} />
          </>
        }
      />
      <Aviso sp={sp} />

      {!!pend?.length && (
        <Card titulo={`Pendientes de confirmación (${pend.length})`} className="mb-6">
          <p className="mb-3 text-sm text-neutral-600">
            {enologo ? 'Revisá y confirmá lo que cargaron los operarios. Mientras están pendientes, los litros que salen quedan reservados.' : 'Esperan la confirmación del enólogo.'}
          </p>
          <div className="divide-y divide-neutral-100">
            {pend.map((m) => (
              <div key={m.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-0 text-sm">
                  <div className="font-medium">Nº {m.numero} · {et(m.tipo)} · {fecha(m.fecha_efecto)}</div>
                  <div className="text-xs text-neutral-600">{m.resumen}</div>
                  <div className="text-xs text-neutral-500">{[m.lotes, m.motivo, m.notas, m.creado_por_nombre && `Cargó ${m.creado_por_nombre}`].filter(Boolean).join(' · ')}</div>
                </div>
                <div className="flex flex-wrap items-end gap-2">
                  {enologo && (
                    <form action={confirmarMovimientoVino}>
                      <input type="hidden" name="id" value={m.id} />
                      <input type="hidden" name="volver" value={ruta} />
                      <Enviar>Confirmar</Enviar>
                    </form>
                  )}
                  {(enologo || m.creado_por === perfil.id) && (
                    <form action={anularMovimientoVino} className="flex items-end gap-2">
                      <input type="hidden" name="id" value={m.id} />
                      <input type="hidden" name="volver" value={ruta} />
                      <input name="motivo" required placeholder="Motivo" className="input w-40 py-1" />
                      <Enviar variante="peligro">Descartar</Enviar>
                    </form>
                  )}
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      <Filtros>
        <Campo label="Estado">
          <select name="estado" defaultValue={sp.estado ?? ''} className="input">
            <option value="">Todos</option><option value="pendiente">Pendientes</option><option value="confirmado">Confirmados</option><option value="anulado">Anulados</option>
          </select>
        </Campo>
        <Campo label="Tipo">
          <select name="tipo" defaultValue={sp.tipo ?? ''} className="input"><option value="">Todos</option>{TIPOS_MOV_VINO.concat('cambio_dueno', 'anulacion').map((t) => <option key={t} value={t}>{et(t)}</option>)}</select>
        </Campo>
        <Campo label="Desde"><input type="date" name="desde" defaultValue={sp.desde} className="input" /></Campo>
        <Campo label="Hasta"><input type="date" name="hasta" defaultValue={sp.hasta} className="input" /></Campo>
        <Campo label="Nº"><input name="n" defaultValue={sp.n} className="input w-24" /></Campo>
        <button className="btn-sec">Filtrar</button>
      </Filtros>

      <Card>
        {!movs?.length ? (
          <Vacio>No hay movimientos con ese filtro.</Vacio>
        ) : (
          <Tabla>
            <thead><tr><th>Nº</th><th>Fecha</th><th>Tipo</th><th>Detalle</th><th className="text-right">Litros</th><th>Motivo / notas</th><th>Por</th><th>Estado</th><th></th></tr></thead>
            <tbody>
              {movs.map((m) => {
                const anulado = m.estado === 'anulado' || !!m.anulado_por_mov;
                const det = m.detalle as { producto?: string; dosis?: string; unidad?: string } | null;
                return (
                  <tr key={m.id} className={anulado ? 'text-neutral-400' : ''}>
                    <td className="font-medium">{m.numero}</td>
                    <td>{fecha(m.fecha_efecto)}</td>
                    <td>{et(m.tipo)}{m.merma_tipo && <span className="text-xs text-neutral-500"> · {et(m.merma_tipo)}</span>}</td>
                    <td className="max-w-md whitespace-normal text-xs">{m.resumen}{det?.producto && <div className="text-neutral-500">{det.producto} {det.dosis} {det.unidad}</div>}</td>
                    <td className="text-right tabular-nums">{litros(m.litros_salen ?? m.litros_entran ?? 0)}</td>
                    <td className="max-w-xs whitespace-normal text-xs text-neutral-600">{[m.motivo, m.notas, m.motivo_anulacion && `Anulado: ${m.motivo_anulacion}`].filter(Boolean).join(' · ')}</td>
                    <td className="text-xs text-neutral-500">{m.creado_por_nombre}</td>
                    <td><Badge estado={anulado ? 'anulado' : m.estado}>{anulado ? 'Anulado' : et(m.estado)}</Badge></td>
                    <td>
                      {enologo && m.estado === 'confirmado' && !m.anulado_por_mov && m.tipo !== 'anulacion' && (
                        <details>
                          <summary className="cursor-pointer text-xs text-red-700">Anular</summary>
                          <form action={anularMovimientoVino} className="mt-2 flex items-end gap-2">
                            <input type="hidden" name="id" value={m.id} />
                            <input type="hidden" name="volver" value={ruta} />
                            <input name="motivo" required placeholder="Motivo" className="input w-40 py-1" />
                            <Enviar variante="peligro" confirmar={`¿Anular el movimiento Nº ${m.numero}? Se registra un contramovimiento que lo compensa.`}>Anular</Enviar>
                          </form>
                        </details>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </Tabla>
        )}
      </Card>
    </>
  );
}
