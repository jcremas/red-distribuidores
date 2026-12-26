import Link from 'next/link';
import { et, fecha } from '@/lib/format';

import { Enviar } from '@/components/client';
import { crearOrdenRecomendacion, posponerRecomendacion, reactivarRecomendacion } from '../acciones';
import { valorAnalisis } from '../analisis/valor';
import { tonoDeColor } from '@/components/svi/tonos';
import { Insignia } from '@/components/svi/insignias';

export type Recomendacion = {
  lote_id: string; lote_codigo: string; lote_nombre: string | null; regla_id: string; codigo: string; nombre: string;
  recomendacion: string; prioridad: string; tipo_orden: string; fuente: string | null; fecha_cata: string | null;
  evidencia: { codigo: string; valor: number; fecha: string; sentido: string | null }[];
  pospuesta_hasta: string | null; pospuesta_nota: string | null; orden_id: string | null; orden_numero: number | null; orden_estado: string | null;
  vigente: boolean;
};

const PRIO: Record<string, number> = { alta: 0, normal: 1, baja: 2 };
export const ordenarRecomendaciones = (r: Recomendacion[]) =>
  [...r].sort((a, b) => Number(!!a.orden_id) - Number(!!b.orden_id) || (PRIO[a.prioridad] ?? 1) - (PRIO[b.prioridad] ?? 1));

/** Recomendaciones de las reglas de bodega (0036): qué se ve, por qué, y la orden de trabajo para resolverlo. */
export function ListaRecomendaciones({ recs, nombres, enologo, volver, conLote = false }: {
  recs: Recomendacion[]; nombres: Record<string, string>; enologo: boolean; volver: string; conLote?: boolean;
}) {
  return (
    <ul className="divide-y divide-border">
      {ordenarRecomendaciones(recs).map((r) => (
        <li key={`${r.lote_id}:${r.regla_id}`} className="py-3">
          <div className="flex flex-wrap items-center gap-2">
            <Insignia tono={tonoDeColor(r.prioridad === 'alta' ? 'rojo' : r.prioridad === 'normal' ? 'ambar' : 'gris')}>{r.prioridad === 'alta' ? 'Prioridad alta' : r.prioridad === 'normal' ? 'Prioridad normal' : 'Prioridad baja'}</Insignia>
            {conLote && <Link href={`/bodega/lotes/${r.lote_id}#recomendaciones`} className="link font-medium">{r.lote_codigo}</Link>}
            <span className="font-medium">{r.nombre}</span>
            {r.orden_id && <Link href="/bodega/ordenes" className="text-xs link">Orden Nº {r.orden_numero} ({et(r.orden_estado ?? '')})</Link>}
          </div>
          <p className="mt-1 text-sm text-foreground/80">{r.recomendacion}</p>
          <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
            {r.evidencia.map((e) => (
              <span key={e.codigo}>
                {nombres[e.codigo] ?? e.codigo}: <b className={e.sentido ? 'text-destructive' : 'text-foreground/80'}>{valorAnalisis(e.valor, 2)}</b> ({fecha(e.fecha)})
              </span>
            ))}
            {r.fecha_cata && <span>Cata del {fecha(r.fecha_cata)}</span>}
            {r.fuente && <span className="italic">{r.fuente}</span>}
          </div>
          {!r.vigente && <p className="mt-1 text-xs text-muted-foreground">Pospuesta hasta el {fecha(r.pospuesta_hasta!)}{r.pospuesta_nota && `: ${r.pospuesta_nota}`}</p>}
          {enologo && (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {!r.orden_id && r.vigente && (
                <form action={crearOrdenRecomendacion}>
                  <input type="hidden" name="lote_id" value={r.lote_id} />
                  <input type="hidden" name="regla_id" value={r.regla_id} />
                  <input type="hidden" name="volver" value={volver} />
                  <Enviar variante="secundario">Crear orden de trabajo</Enviar>
                </form>
              )}
              {r.vigente ? (
                <form action={posponerRecomendacion} className="flex flex-wrap items-center gap-2">
                  <input type="hidden" name="lote_id" value={r.lote_id} />
                  <input type="hidden" name="regla_id" value={r.regla_id} />
                  <input type="hidden" name="volver" value={volver} />
                  <select name="dias" defaultValue="30" aria-label="Posponer por" className="input py-1 text-xs">
                    <option value="7">7 días</option><option value="30">30 días</option><option value="90">90 días</option>
                  </select>
                  <input name="nota" placeholder="Motivo (opcional)" aria-label="Motivo" className="input py-1 text-xs" />
                  <Enviar variante="secundario">Posponer</Enviar>
                </form>
              ) : (
                <form action={reactivarRecomendacion}>
                  <input type="hidden" name="lote_id" value={r.lote_id} />
                  <input type="hidden" name="regla_id" value={r.regla_id} />
                  <input type="hidden" name="volver" value={volver} />
                  <Enviar variante="secundario">Reactivar</Enviar>
                </form>
              )}
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}
