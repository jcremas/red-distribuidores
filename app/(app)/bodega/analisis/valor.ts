import { nf } from '@/lib/format';
export const valorAnalisis = (v: number | string | null | undefined, decimales = 2) =>
  v == null || v === '' ? '—' : nf(Number(v), { minimumFractionDigits: decimales, maximumFractionDigits: decimales });

/** Gramos de metabisulfito de potasio para subir `mgL` de SO₂ libre en `litros` (rinde ~57 % de SO₂; orientativo:
 *  parte del agregado se combina, por eso conviene medir de nuevo a las 24-48 h). */
export const gramosMetabisulfito = (mgL: number, litros: number) => (mgL * litros) / 0.57 / 1000;

export const flecha = (s: string | null | undefined) =>
  s === 'alto' ? '▲' : s === 'bajo' ? '▼' : '';
