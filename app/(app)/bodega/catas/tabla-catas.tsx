import Link from 'next/link';
import { et, fecha, nf } from '@/lib/format';

import { Enviar } from '@/components/client';
import { borrarCata } from '../acciones';
import { tonoEstado } from '@/components/svi/tonos';
import { Insignia } from '@/components/svi/insignias';
import { TablaApilada } from '@/components/svi/tabla-apilada';

export type Cata = {
  id: string; numero: number; lote_id: string; lote_codigo: string; vasija_codigo: string | null; fecha: string; motivo: string;
  catador_nombre: string | null; catadores: string | null; vista_color: string | null; limpidez: string | null;
  nariz_intensidad: number | null; nariz_descriptores: string | null; boca_acidez: number | null; boca_taninos: number | null;
  boca_cuerpo: number | null; boca_alcohol: number | null; persistencia: number | null; equilibrio: number | null;
  boca_descriptores: string | null; defectos: string[]; puntaje: number | null; dictamen: string | null; notas: string | null;
};

const ESCALAS: [keyof Cata, string][] = [['boca_acidez', 'Acidez'], ['boca_taninos', 'Taninos'], ['boca_cuerpo', 'Cuerpo'], ['boca_alcohol', 'Alcohol'], ['persistencia', 'Persistencia'], ['equilibrio', 'Equilibrio']];

/** Puntos 1 a 5 de la boca, con el número en texto para no depender del dibujo. */
function Perfil({ c }: { c: Cata }) {
  const v = ESCALAS.filter(([k]) => c[k] != null);
  if (!v.length) return null;
  return (
    <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
      {v.map(([k, t]) => (
        <span key={k} className="whitespace-nowrap">
          {t} <span aria-hidden className="tracking-tighter text-primary">{'●'.repeat(Number(c[k]))}<span className="text-muted-foreground">{'●'.repeat(5 - Number(c[k]))}</span></span> <span className="tabular-nums">{String(c[k])}</span>
        </span>
      ))}
    </div>
  );
}

export function TablaCatas({ catas, conLote, enologo, volver }: { catas: Cata[]; conLote: boolean; enologo: boolean; volver: string }) {
  return (
    <TablaApilada>
      <thead><tr><th>Fecha</th>{conLote && <th>Lote</th>}<th>Catador</th><th>Nariz y boca</th><th>Defectos</th><th className="text-right">Puntaje</th><th>Dictamen</th><th></th></tr></thead>
      <tbody>
        {catas.map((c) => (
          <tr key={c.id} className="align-top">
            <td className="whitespace-nowrap">{fecha(c.fecha)}<div className="text-xs text-muted-foreground">{et(c.motivo)}</div></td>
            {conLote && <td className="whitespace-nowrap"><Link href={`/bodega/lotes/${c.lote_id}#catas`} className="link">{c.lote_codigo}</Link>{c.vasija_codigo && <div className="text-xs text-muted-foreground">{c.vasija_codigo}</div>}</td>}
            <td className="text-xs">{c.catador_nombre}{c.catadores && <div className="text-muted-foreground">con {c.catadores}</div>}</td>
            <td className="max-w-md space-y-1 text-xs">
              {(c.vista_color || c.limpidez) && <div><span className="text-muted-foreground">Vista:</span> {[c.vista_color, c.limpidez && et(c.limpidez)].filter(Boolean).join(', ')}</div>}
              {c.nariz_descriptores && <div><span className="text-muted-foreground">Nariz:</span> {c.nariz_descriptores}</div>}
              {c.boca_descriptores && <div><span className="text-muted-foreground">Boca:</span> {c.boca_descriptores}</div>}
              <Perfil c={c} />
              {c.notas && <div className="italic text-muted-foreground">{c.notas}</div>}
            </td>
            <td className="text-xs">{c.defectos?.length ? c.defectos.map((d) => <Insignia key={d} tono="peligro">{et(d)}</Insignia>) : <span className="text-muted-foreground">Ninguno</span>}</td>
            <td className="text-right text-base font-semibold tabular-nums">{c.puntaje != null ? nf(Number(c.puntaje)) : '—'}</td>
            <td>{c.dictamen ? <Insignia tono={tonoEstado(c.dictamen)}>{et(c.dictamen)}</Insignia> : '—'}</td>
            <td>
              {enologo && (
                <form action={borrarCata}>
                  <input type="hidden" name="id" value={c.id} />
                  <input type="hidden" name="volver" value={volver} />
                  <Enviar variante="peligro" confirmar="¿Borrar esta cata?">Borrar</Enviar>
                </form>
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </TablaApilada>
  );
}
