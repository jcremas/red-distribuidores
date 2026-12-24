import { Ban, CheckCheck, CircleDot, PackageCheck, Send, Waypoints, type LucideIcon } from 'lucide-react';
import type { Seguimiento } from '@/lib/seguimiento';
import { fechaHora } from '@/lib/portal';

const ICONOS: Record<string, LucideIcon> = { enviado: Send, derivado: Waypoints, confirmado: CheckCheck, entregado: PackageCheck };

/** Recorrido del pedido: vertical en el celular, horizontal desde sm. Hecho / actual / pendiente se distinguen por ícono, texto y color. */
export function RecorridoPedido({ s, compacto = false }: { s: Seguimiento; compacto?: boolean }) {
  const actualTxt = s.actual >= 0 ? s.etapas[s.actual].texto : null;
  return (
    <div className="space-y-2">
      <ol aria-label={`Seguimiento del pedido${s.corte ? `: ${s.corte.estado}` : actualTxt ? `: ${actualTxt}` : ''}`}
        className="flex flex-col gap-0 sm:flex-row sm:items-start">
        {s.etapas.map((e, i) => {
          const hecho = !s.corte ? i <= s.actual : i <= s.actual;
          const actual = !s.corte && i === s.actual;
          const pendiente = !hecho;
          const Icono = ICONOS[e.id] ?? CircleDot;
          return (
            <li key={e.id} aria-current={actual ? 'step' : undefined}
              className="relative flex min-h-[48px] flex-1 items-start gap-3 pb-3 sm:flex-col sm:items-center sm:gap-1.5 sm:pb-0 sm:text-center">
              {i > 0 && <span aria-hidden className={`absolute -top-3 left-4 h-3 w-0.5 sm:left-auto sm:right-1/2 sm:top-4 sm:h-0.5 sm:w-full ${hecho ? 'bg-primary' : 'bg-border'}`} />}
              {i < s.etapas.length - 1 && <span aria-hidden className={`absolute left-4 top-8 h-[calc(100%-2rem)] w-0.5 sm:hidden ${i < s.actual ? 'bg-primary' : 'bg-border'}`} />}
              <span className={`relative z-10 grid h-8 w-8 shrink-0 place-items-center rounded-full border ${hecho ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card text-muted-foreground'} ${actual ? 'ring-4 ring-primary/20' : ''}`}>
                <Icono className="h-4 w-4" aria-hidden />
              </span>
              <span className="min-w-0 pt-1 sm:pt-0">
                <span className={`block text-sm font-medium leading-tight sm:text-xs ${pendiente ? 'text-muted-foreground' : 'text-foreground'}`}>
                  {e.texto}<span className="sr-only">{actual ? ' (etapa actual)' : hecho ? ' (hecho)' : ' (pendiente)'}</span>
                </span>
                {!compacto && e.detalle && <span className="block text-xs text-muted-foreground sm:hidden">{e.detalle}</span>}
                {e.en && <span className="block text-[11px] tabular-nums text-muted-foreground">{fechaHora(e.en)}</span>}
              </span>
            </li>
          );
        })}
      </ol>
      {s.corte && (
        <p className="flex items-start gap-2 rounded-lg border border-dashed border-destructive/40 px-3 py-2 text-sm text-foreground">
          <Ban className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden /> <span>{s.corte.texto.replace(/\.?$/, '.')} El pedido no siguió el recorrido.</span>
        </p>
      )}
    </div>
  );
}
