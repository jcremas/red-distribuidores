import { et, ESTADOS_VASIJA, TIPOS_VASIJA } from '@/lib/format';
import { Campo } from '@/components/ui';
import { Enviar } from '@/components/client';
import { guardarVasija } from '../acciones';

export type Sector = { id: string; nombre: string; establecimiento: string };
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Vasija = Record<string, any>;

/** Alta y edición de una vasija (solo el enólogo la guarda; el resto la ve deshabilitada). */
export function FormVasija({ v, sectores, editable, compacto = false, id }: { v?: Vasija; sectores: Sector[]; editable: boolean; compacto?: boolean; id?: string }) {
  const d = !editable;
  // compacto: dentro de un panel lateral (dos columnas; el botón va en el pie del panel).
  const k = compacto
    ? { grid: 'grid grid-cols-2 gap-3', sec: 'col-span-2', todo: 'col-span-2', barrica: 'mt-3 grid grid-cols-2 gap-3', notas: 'col-span-2', pie: 'col-span-2' }
    : { grid: 'grid gap-3 md:grid-cols-3 lg:grid-cols-6', sec: 'lg:col-span-2', todo: 'md:col-span-3 lg:col-span-6', barrica: 'mt-3 grid gap-3 md:grid-cols-5', notas: 'md:col-span-3 lg:col-span-4', pie: 'lg:col-span-2' };
  return (
    <form id={id} action={guardarVasija} className={k.grid}>
      {v && <input type="hidden" name="id" value={v.id} />}
      <Campo label="Código"><input name="codigo" defaultValue={v?.codigo ?? ''} required disabled={d} className="input w-full uppercase" placeholder="T01" /></Campo>
      <Campo label="Sector" className={k.sec}>
        <select name="sector_id" defaultValue={v?.sector_id ?? ''} required disabled={d} className="input w-full">
          <option value="">— Elegí —</option>
          {sectores.map((s) => <option key={s.id} value={s.id}>{s.establecimiento} · {s.nombre}</option>)}
        </select>
      </Campo>
      <Campo label="Tipo">
        <select name="tipo" defaultValue={v?.tipo ?? 'tanque'} disabled={d} className="input w-full">
          {TIPOS_VASIJA.map((t) => <option key={t} value={t}>{et(t)}</option>)}
        </select>
      </Campo>
      <Campo label="Capacidad (L)"><input name="capacidad_l" type="number" step="0.01" min="0.01" defaultValue={v?.capacidad_l ?? ''} required disabled={d} className="input w-full" /></Campo>
      <Campo label="Estado">
        <select name="estado" defaultValue={v?.estado ?? 'operativa'} disabled={d} className="input w-full">
          {ESTADOS_VASIJA.map((t) => <option key={t} value={t}>{et(t)}</option>)}
        </select>
      </Campo>
      <Campo label="Material"><input name="material" defaultValue={v?.material ?? ''} disabled={d} className="input w-full" placeholder="Acero, hormigón, roble…" /></Campo>
      <Campo label="Revestimiento"><input name="revestimiento" defaultValue={v?.revestimiento ?? ''} disabled={d} className="input w-full" placeholder="Epoxi…" /></Campo>
      <Campo label="Grupo"><input name="grupo" defaultValue={v?.grupo ?? ''} disabled={d} className="input w-full" placeholder="Barricas francesas 2024" /></Campo>
      <Campo label="Orden en el mapa"><input name="orden" type="number" defaultValue={v?.orden ?? 0} disabled={d} className="input w-full" /></Campo>
      <label className="flex items-center gap-2 pt-5 text-sm"><input type="checkbox" name="control_temperatura" defaultChecked={!!v?.control_temperatura} disabled={d} /> Control de temperatura</label>
      {v && <label className="flex items-center gap-2 pt-5 text-sm"><input type="checkbox" name="limpia" defaultChecked={!!v.limpia} disabled={d} /> Limpia</label>}
      <details className={k.todo} open={v?.tipo === 'barrica'}>
        <summary className="cursor-pointer text-xs font-medium text-muted-foreground">Datos de barrica</summary>
        <div className={k.barrica}>
          <Campo label="Tonelero"><input name="tonelero" defaultValue={v?.tonelero ?? ''} disabled={d} className="input w-full" /></Campo>
          <Campo label="Origen del roble"><input name="roble_origen" defaultValue={v?.roble_origen ?? ''} disabled={d} className="input w-full" placeholder="Francés, americano…" /></Campo>
          <Campo label="Tostado"><input name="tostado" defaultValue={v?.tostado ?? ''} disabled={d} className="input w-full" placeholder="Medio, medio plus…" /></Campo>
          <Campo label="Año"><input name="anio" type="number" defaultValue={v?.anio ?? ''} disabled={d} className="input w-full" /></Campo>
          <Campo label="Usos"><input name="usos" type="number" min="0" defaultValue={v?.usos ?? 0} disabled={d} className="input w-full" /></Campo>
        </div>
      </details>
      <Campo label="Notas" className={k.notas}><input name="notas" defaultValue={v?.notas ?? ''} disabled={d} className="input w-full" /></Campo>
      {editable && !compacto && (
        <div className={`flex items-end gap-3 ${k.pie}`}>
          {v && <label className="flex items-center gap-1 pb-2 text-sm"><input type="checkbox" name="activo" defaultChecked={v.activo} /> Activa</label>}
          <Enviar>{v ? 'Guardar' : 'Crear vasija'}</Enviar>
        </div>
      )}
    </form>
  );
}
