import { et, METODOS_MEDICION } from '@/lib/format';
import { Enviar } from '@/components/client';
import { medirVasija } from '../acciones';
import { FormOffline } from '@/components/sin-conexion';

export type LoteOpcion = { id: string; codigo: string; nombre: string | null };

// Carga lo medido en una vasija dentro de un inventario abierto.
// Si el sistema la tiene vacía, pide de qué lote es lo que se encontró.
export function FormMedir({
  inventarioId, vasijaId, codigo, medido, metodo, nota, loteId, vacia, lotes, volver, compacto = false, aforo = false,
}: {
  inventarioId: string; vasijaId: string; codigo: string; medido: number | null; metodo: string | null; nota: string | null;
  loteId: string | null; vacia: boolean; lotes: LoteOpcion[]; volver: string; compacto?: boolean;
  /** La vasija tiene tabla de aforo: se puede cargar la varilla en cm */
  aforo?: boolean;
}) {
  return (
    <FormOffline action={medirVasija} tipo="medicion" etiqueta={aforo ? `Medición de ${codigo}: {litros} L · varilla {cm} cm` : `Medición de ${codigo}: {litros} L`} className={`flex flex-wrap items-end gap-2 ${compacto ? '' : 'text-sm'}`}>
      <input type="hidden" name="inventario_id" value={inventarioId} />
      <input type="hidden" name="vasija_id" value={vasijaId} />
      <input type="hidden" name="volver" value={volver} />
      <label className="flex flex-col gap-1">
        {!compacto && <span className="text-xs font-medium text-muted-foreground">Litros medidos</span>}
        <input name="litros" type="number" step="0.01" min="0" inputMode="decimal" defaultValue={medido ?? ''} placeholder="Litros" className="input w-28" aria-label="Litros medidos" />
      </label>
      {aforo && (
        <label className="flex flex-col gap-1">
          {!compacto && <span className="text-xs font-medium text-muted-foreground">o varilla (cm)</span>}
          <input name="cm" type="number" step="0.1" min="0" inputMode="decimal" placeholder="cm" className="input w-20" aria-label="Medida de varilla en cm" title="Si dejás los litros vacíos, la tabla de aforo pasa los cm a litros" />
        </label>
      )}
      <label className="flex flex-col gap-1">
        {!compacto && <span className="text-xs font-medium text-muted-foreground">Cómo</span>}
        <select name="metodo" defaultValue={metodo ?? 'varilla'} className="input" aria-label="Método de medición">
          {METODOS_MEDICION.map((m) => <option key={m} value={m}>{et(m)}</option>)}
        </select>
      </label>
      {vacia && (
        <label className="flex flex-col gap-1">
          {!compacto && <span className="text-xs font-medium text-muted-foreground">Lote (si tiene vino)</span>}
          <select name="lote_id" defaultValue={loteId ?? ''} className="input max-w-48" aria-label="Lote del vino hallado">
            <option value="">— Lote —</option>
            {lotes.map((l) => <option key={l.id} value={l.id}>{l.codigo}{l.nombre ? ` · ${l.nombre}` : ''}</option>)}
          </select>
        </label>
      )}
      <label className="flex flex-col gap-1">
        {!compacto && <span className="text-xs font-medium text-muted-foreground">Nota</span>}
        <input name="nota" defaultValue={nota ?? ''} placeholder="Nota" className="input w-36" aria-label="Nota" />
      </label>
      <Enviar variante={medido === null ? 'primario' : 'secundario'}>{medido === null ? 'Guardar' : 'Corregir'}</Enviar>
    </FormOffline>
  );
}
