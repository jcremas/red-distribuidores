// Fila de costos_lotes() (0043)
export type CostoLote = {
  lote_id: string; codigo: string; nombre: string | null; estado: string; regimen: string; color: string | null; litros: number;
  origen: number; insumos: number; elaboracion: number; guarda: number; financiero: number; otros: number;
  total: number; costo_litro: number | null; incompleto: boolean;
};
