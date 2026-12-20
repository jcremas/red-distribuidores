import { et, LABORES } from '@/lib/format';
import { Campo } from '@/components/ui';
import { Enviar } from '@/components/client';
import { registrarControl } from '../acciones';
import { FormOffline } from '@/components/sin-conexion';

/** Carga de un control de fermentación: medición (densidad, temperatura, °Brix) y/o labor. */
export function FormControl({ loteId, vasijas, volver }: { loteId: string; vasijas: { id: string; codigo: string }[]; volver: string }) {
  return (
    <FormOffline action={registrarControl} tipo="control" etiqueta="Control de fermentación ({fecha}): densidad {densidad}, {temperatura} °C" ahora={{ fecha: 'datetime' }} className="grid gap-3 md:grid-cols-4 lg:grid-cols-8">
      <input type="hidden" name="lote_id" value={loteId} />
      <input type="hidden" name="volver" value={volver} />
      <Campo label="Cuándo" className="lg:col-span-2" ayuda="Vacío = ahora"><input type="datetime-local" name="fecha" className="input w-full" /></Campo>
      {vasijas.length > 1 && (
        <Campo label="Vasija">
          <select name="vasija_id" className="input w-full"><option value="">Todas</option>{vasijas.map((v) => <option key={v.id} value={v.id}>{v.codigo}</option>)}</select>
        </Campo>
      )}
      {vasijas.length === 1 && <input type="hidden" name="vasija_id" value={vasijas[0].id} />}
      <Campo label="Densidad" ayuda="1,090 o 1090"><input name="densidad" inputMode="decimal" className="input w-full" /></Campo>
      <Campo label="Temp. (°C)"><input name="temperatura" inputMode="decimal" className="input w-full" /></Campo>
      <Campo label="°Brix"><input name="brix" inputMode="decimal" className="input w-full" /></Campo>
      <Campo label="Labor">
        <select name="labor" className="input w-full"><option value="">—</option>{LABORES.map((l) => <option key={l} value={l}>{et(l)}</option>)}</select>
      </Campo>
      <Campo label="Producto"><input name="producto" className="input w-full" placeholder="Levadura, nutriente…" /></Campo>
      <Campo label="Dosis"><input name="dosis" className="input w-full" placeholder="20 g/hL" /></Campo>
      <Campo label="Notas" className="md:col-span-3 lg:col-span-6"><input name="notas" className="input w-full" /></Campo>
      <div className="flex items-end"><Enviar>Guardar control</Enviar></div>
    </FormOffline>
  );
}
