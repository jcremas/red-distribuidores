import { tonoPorEstado } from '@/components/ui';
/** Tonos del estilo 3.0 (skill ux-ui-svi). Verde, ámbar y rojo se usan solo para estados y alarmas. */
export type Tono = 'ok' | 'alerta' | 'peligro' | 'neutro' | 'info' | 'vino' | 'oro';

export const TONO: Record<Tono, string> = {
  ok: 'bg-success/10 text-success border-success/25',
  alerta: 'bg-warning/15 text-warning-foreground border-warning/35',
  peligro: 'bg-destructive/10 text-destructive border-destructive/25',
  neutro: 'bg-muted text-muted-foreground border-border',
  info: 'bg-info/10 text-info border-info/25',
  vino: 'bg-primary/10 text-primary border-primary/20',
  oro: 'bg-gold/20 text-foreground border-gold/50',
};

export const TEXTO_TONO: Record<Tono, string> = {
  ok: 'text-success',
  alerta: 'text-warning-foreground',
  peligro: 'text-destructive',
  neutro: 'text-muted-foreground',
  info: 'text-info',
  vino: 'text-primary',
  oro: 'text-foreground',
};

/** Color del vino: igual en todas las pantallas. */
export const FONDO_VINO: Record<string, string> = {
  tinto: 'bg-wine-tinto',
  blanco: 'bg-wine-blanco',
  rosado: 'bg-wine-rosado',
  naranjo: 'bg-wine-naranjo',
};
export const NOMBRE_VINO: Record<string, string> = { tinto: 'Tinto', blanco: 'Blanco', rosado: 'Rosado', naranjo: 'Naranjo' };
export const fondoVino = (c: string | null | undefined) => (c && FONDO_VINO[c]) || 'bg-muted-foreground/40';

/** Tono de una insignia según el estado (misma tabla que el `Badge` viejo, `tonoPorEstado` de components/ui). */
const DE_VIEJO: Record<string, Tono> = { verde: 'ok', rojo: 'peligro', ambar: 'alerta', azul: 'info', vino: 'vino', oro: 'oro', gris: 'neutro' };
export const tonoEstado = (estado: string | null | undefined): Tono => DE_VIEJO[tonoPorEstado[estado ?? ''] ?? 'gris'] ?? 'neutro';
/** Tono 3.0 de un color del `Badge` viejo (verde, rojo, ambar, azul, vino, oro, gris). */
export const tonoDeColor = (color: string | null | undefined): Tono => DE_VIEJO[color ?? 'gris'] ?? 'neutro';
