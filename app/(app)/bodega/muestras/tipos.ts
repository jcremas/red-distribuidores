import { nf } from '@/lib/format';
export type Muestra = {
  id: string; numero: number; codigo: string; proveedor_id: string | null; proveedor_nombre: string | null; proveedor: string | null;
  color: string | null; varietal: string | null; anada: number | null; origen: string | null; descripcion: string | null;
  litros_ofrecidos: number; fecha_recepcion: string; oferta_vence: string | null; ubicacion: string | null; notas: string | null;
  estado: string; etapa: string; calificacion: string | null; motivo_evaluacion: string | null; evaluada_en: string | null; evaluada_por_nombre: string | null;
  litros_comprados: number | null; motivo_compra: string | null; compra_en: string | null; compra_por_nombre: string | null;
  lote_id: string | null; lote_codigo: string | null; creado_por_nombre: string | null;
  analisis: number; catas: number; puntaje: number | null; defectos: string[]; dictamenes: string[];
  valores: Record<string, number>; alertas: Record<string, string>; so2_molecular: number | null;
};
export type Precio = { muestra_id: string; precio_litro: number; moneda: string; condiciones: string | null };

export const vino = (m: Pick<Muestra, 'color' | 'varietal' | 'anada'>) =>
  [m.varietal, m.color ? m.color : null, m.anada].filter(Boolean).join(' · ') || '—';

export const precioTexto = (p?: Precio) =>
  p ? `${p.moneda === 'USD' ? 'US$' : '$'} ${nf(Number(p.precio_litro), { maximumFractionDigits: 2 })}/L` : '—';
