import { TIPOS_ORDEN } from '@/lib/format';

export type RespuestaIA = {
  resumen: string;
  diagnostico: { problema: string; evidencia: string; gravedad: 'alta' | 'media' | 'baja' }[];
  acciones: { titulo: string; detalle: string; prioridad: 'alta' | 'normal' | 'baja'; tipo_orden: string; ensayo_previo: string; verificar: string }[];
  analisis_sugeridos: { parametro: string; motivo: string }[];
  no_hacer: string[];
  datos_faltantes: string[];
  confianza: 'alta' | 'media' | 'baja';
};

const texto = { type: 'string' };
const objeto = (props: Record<string, unknown>) => ({
  type: 'object',
  properties: props,
  required: Object.keys(props),
  additionalProperties: false,
});

// Esquema de salida estructurada (output_config.format): la API garantiza que la respuesta lo cumple.
export const ESQUEMA_RESPUESTA = objeto({
  resumen: texto,
  diagnostico: { type: 'array', items: objeto({ problema: texto, evidencia: texto, gravedad: { type: 'string', enum: ['alta', 'media', 'baja'] } }) },
  acciones: {
    type: 'array',
    items: objeto({
      titulo: texto,
      detalle: texto,
      prioridad: { type: 'string', enum: ['alta', 'normal', 'baja'] },
      tipo_orden: { type: 'string', enum: TIPOS_ORDEN },
      ensayo_previo: texto,
      verificar: texto,
    }),
  },
  analisis_sugeridos: { type: 'array', items: objeto({ parametro: texto, motivo: texto }) },
  no_hacer: { type: 'array', items: texto },
  datos_faltantes: { type: 'array', items: texto },
  confianza: { type: 'string', enum: ['alta', 'media', 'baja'] },
});
