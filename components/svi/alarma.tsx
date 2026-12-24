import Link from 'next/link';
import { Check, ClipboardList, ClipboardPlus, Clock, Droplets, LineChart, User } from 'lucide-react';
import { crearOrdenRecomendacion, posponerRecomendacion } from '@/app/(app)/bodega/acciones';
import { Insignia, InsigniaPrioridad, type Prioridad } from './insignias';
import { BOTON } from './pagina';
import { EnviarSvi } from './enviar';

export type Alarma = {
  id: string;
  prioridad: Prioridad;
  area: string;
  titulo: string;
  porque: string;
  responsable?: string | null;
  /** Recomendación de las reglas de bodega: crea su orden y se pospone con las acciones existentes. */
  recomendacion?: { lote_id: string; regla_id: string };
  enlaces?: { href: string; texto: string; icono?: 'curva' | 'orden' | 'control' | 'ver' | 'nueva'; principal?: boolean }[];
};

const ICONO = { curva: LineChart, orden: ClipboardList, control: Droplets, ver: Check, nueva: ClipboardPlus };
const BORDE: Record<Prioridad, string> = { Alta: 'border-l-destructive', Media: 'border-l-warning', Baja: 'border-l-border' };

/** Alarma con qué pasó, por qué importa y las acciones en el lugar. */
export function AlarmaTarjeta({ alarma, puedeActuar, volver }: { alarma: Alarma; puedeActuar: boolean; volver: string }) {
  const r = alarma.recomendacion;
  return (
    <article className={`rounded-xl border border-l-4 border-border bg-card p-4 shadow-soft ${BORDE[alarma.prioridad]}`}>
      <div className="flex flex-wrap items-center gap-2">
        <InsigniaPrioridad prioridad={alarma.prioridad} />
        <Insignia>{alarma.area}</Insignia>
        {alarma.responsable && (
          <span className="ml-auto inline-flex items-center gap-1 text-xs text-muted-foreground"><User className="h-3 w-3" aria-hidden /> {alarma.responsable}</span>
        )}
      </div>
      <h3 className="mt-2 text-[15px] font-semibold leading-snug text-foreground">{alarma.titulo}</h3>
      <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{alarma.porque}</p>
      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        {r && puedeActuar && (
          <form action={crearOrdenRecomendacion}>
            <input type="hidden" name="lote_id" value={r.lote_id} />
            <input type="hidden" name="regla_id" value={r.regla_id} />
            <input type="hidden" name="volver" value={volver} />
            <EnviarSvi><ClipboardPlus className="h-4 w-4" aria-hidden /> Crear orden de trabajo</EnviarSvi>
          </form>
        )}
        {alarma.enlaces?.map((e) => {
          const I = e.icono ? ICONO[e.icono] : null;
          return (
            <Link key={e.href + e.texto} href={e.href} className={e.principal ? BOTON.primario : BOTON.borde}>
              {I && <I className="h-4 w-4" aria-hidden />} {e.texto}
            </Link>
          );
        })}
        {r && puedeActuar && (
          <details className="relative">
            <summary className={`${BOTON.fantasma} cursor-pointer list-none`}><Clock className="h-4 w-4" aria-hidden /> Posponer</summary>
            <form action={posponerRecomendacion} className="absolute left-0 z-20 mt-1 w-72 space-y-2 rounded-xl border border-border bg-card p-3 shadow-lift">
              <input type="hidden" name="lote_id" value={r.lote_id} />
              <input type="hidden" name="regla_id" value={r.regla_id} />
              <input type="hidden" name="volver" value={volver} />
              <p className="text-sm font-medium text-foreground">¿Por qué la posponés?</p>
              <select name="nota" aria-label="Motivo" className="w-full rounded-lg border border-border bg-card px-2 py-1.5 text-sm">
                <option>Espero resultado de laboratorio</option>
                <option>Ya está en una orden</option>
                <option>Lo veo más adelante</option>
              </select>
              <div className="flex items-center gap-2">
                <select name="dias" defaultValue="7" aria-label="Posponer por" className="rounded-lg border border-border bg-card px-2 py-1.5 text-sm">
                  <option value="7">7 días</option><option value="30">30 días</option><option value="90">90 días</option>
                </select>
                <EnviarSvi>Listo</EnviarSvi>
              </div>
            </form>
          </details>
        )}
      </div>
    </article>
  );
}
