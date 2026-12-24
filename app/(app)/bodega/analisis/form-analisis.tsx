import { et, hoy, MOTIVOS_ANALISIS } from '@/lib/format';
import { Campo } from '@/components/ui';
import { Enviar } from '@/components/client';
import { FormOffline } from '@/components/sin-conexion';
import { registrarAnalisis } from '../acciones';

export type Parametro = {
  id: string; codigo: string; nombre: string; unidad: string | null; decimales: number;
  minimo: number | null; maximo: number | null; alerta_min: number | null; alerta_max: number | null;
  fuente?: string | null; calculado?: boolean; tolerancia_contraste?: number | null;
};
export type LoteOpcion = { id: string; codigo: string; nombre: string | null };

const rango = (p: Parametro) =>
  p.alerta_min != null && p.alerta_max != null ? `Alerta fuera de ${p.alerta_min}–${p.alerta_max}`
  : p.alerta_min != null ? `Alerta debajo de ${p.alerta_min}`
  : p.alerta_max != null ? `Alerta arriba de ${p.alerta_max}` : undefined;

/** Alta de un análisis: los datos de la muestra y un valor por parámetro (los vacíos no se guardan). */
export function FormAnalisis({
  loteId, muestraId, lotes, vasijas, parametros, laboratorios, volver,
}: {
  loteId?: string; muestraId?: string; lotes?: LoteOpcion[]; vasijas: { id: string; codigo: string }[]; parametros: Parametro[];
  laboratorios: string[]; volver: string;
}) {
  return (
    <FormOffline action={registrarAnalisis} tipo="analisis" etiqueta="Análisis del {fecha_muestra} ({laboratorio})" ahora={{ fecha_muestra: 'date' }} className="space-y-4">
      <input type="hidden" name="volver" value={volver} />
      <div className="grid gap-3 md:grid-cols-3 lg:grid-cols-6">
        {muestraId ? (
          <input type="hidden" name="muestra_id" value={muestraId} />
        ) : loteId ? (
          <input type="hidden" name="lote_id" value={loteId} />
        ) : (
          <Campo label="Lote" className="lg:col-span-2">
            <select name="lote_id" required className="input w-full" defaultValue="">
              <option value="" disabled>Elegí el lote</option>
              {(lotes ?? []).map((l) => <option key={l.id} value={l.id}>{l.codigo}{l.nombre ? ` · ${l.nombre}` : ''}</option>)}
            </select>
          </Campo>
        )}
        {!muestraId && vasijas.length > 0 && (
          <Campo label="Vasija">
            <select name="vasija_id" className="input w-full"><option value="">Del lote</option>{vasijas.map((v) => <option key={v.id} value={v.id}>{v.codigo}</option>)}</select>
          </Campo>
        )}
        <Campo label="Muestra"><input type="date" name="fecha_muestra" defaultValue={hoy()} className="input w-full" /></Campo>
        <Campo label="Resultado"><input type="date" name="fecha_resultado" className="input w-full" /></Campo>
        {muestraId ? <input type="hidden" name="motivo" value="otro" /> : <Campo label="Motivo">
          <select name="motivo" className="input w-full">{MOTIVOS_ANALISIS.map((m) => <option key={m} value={m}>{et(m)}</option>)}</select>
        </Campo>}
        <Campo label="Laboratorio" className="lg:col-span-2">
          <input name="laboratorio" list="laboratorios" className="input w-full" placeholder="Propio, INV, laboratorio externo…" />
          <datalist id="laboratorios">{laboratorios.map((l) => <option key={l} value={l} />)}</datalist>
        </Campo>
        <Campo label="Protocolo Nº"><input name="protocolo" className="input w-full" /></Campo>
      </div>
      <div className="grid grid-cols-2 items-start gap-3 md:grid-cols-4 lg:grid-cols-6">
        {parametros.map((p) => (
          <label key={p.id} className="flex flex-col">
            <span className="mb-1 flex min-h-8 flex-col justify-end text-xs font-medium leading-tight text-muted-foreground">
              <span>{p.nombre}</span>
              {p.unidad && <span className="font-normal text-muted-foreground">{p.unidad}</span>}
            </span>
            <input name={`v_${p.id}`} inputMode="decimal" className="input w-full tabular-nums" />
            {rango(p) && <span className="mt-1 text-xs text-muted-foreground">{rango(p)}</span>}
          </label>
        ))}
      </div>
      <Campo label="Notas"><input name="notas" className="input w-full" /></Campo>
      <Enviar>Guardar análisis</Enviar>
    </FormOffline>
  );
}
