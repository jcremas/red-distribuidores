import { DEFECTOS_CATA, DICTAMENES, et, hoy, LIMPIDECES, MOTIVOS_CATA } from '@/lib/format';
import { Campo } from '@/components/ui';
import { Enviar } from '@/components/client';
import { FormOffline } from '@/components/sin-conexion';
import { registrarCata } from '../acciones';
import type { LoteOpcion } from '../analisis/form-analisis';

function Escala({ name, label }: { name: string; label: string }) {
  return (
    <fieldset>
      <legend className="mb-1 text-xs font-medium text-muted-foreground">{label}</legend>
      <div className="flex gap-1">
        {[1, 2, 3, 4, 5].map((n) => (
          <label key={n} className="cursor-pointer">
            <input type="radio" name={name} value={n} className="peer sr-only" />
            <span className="flex h-8 w-8 items-center justify-center rounded-md border border-border text-sm peer-checked:border-primary peer-checked:bg-primary peer-checked:text-primary-foreground peer-focus-visible:ring-2 peer-focus-visible:ring-primary/40">{n}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** Ficha de cata: vista, nariz, boca (escalas 1 a 5), defectos, puntaje y dictamen. */
export function FormCata({ loteId, muestraId, lotes, vasijas, volver }: { loteId?: string; muestraId?: string; lotes?: LoteOpcion[]; vasijas: { id: string; codigo: string }[]; volver: string }) {
  return (
    <FormOffline action={registrarCata} tipo="cata" etiqueta="Cata del {fecha}: {puntaje} puntos" ahora={{ fecha: 'date' }} className="space-y-5">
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
        <Campo label="Fecha"><input type="date" name="fecha" defaultValue={hoy()} className="input w-full" /></Campo>
        {muestraId ? <input type="hidden" name="motivo" value="otro" /> : <Campo label="Motivo">
          <select name="motivo" className="input w-full">{MOTIVOS_CATA.map((m) => <option key={m} value={m}>{et(m)}</option>)}</select>
        </Campo>}
        <Campo label="Otros catadores" className="lg:col-span-2"><input name="catadores" className="input w-full" placeholder="Nombres, si hubo panel" /></Campo>
      </div>

      <section>
        <h3 className="mb-2 text-sm font-semibold">Vista</h3>
        <div className="grid items-end gap-3 md:grid-cols-3">
          <Campo label="Color / tono"><input name="vista_color" className="input w-full" placeholder="Rojo violáceo, granate…" /></Campo>
          <Escala name="vista_intensidad" label="Intensidad" />
          <Campo label="Limpidez">
            <select name="limpidez" className="input w-full"><option value="">—</option>{LIMPIDECES.map((x) => <option key={x} value={x}>{et(x)}</option>)}</select>
          </Campo>
        </div>
      </section>

      <section>
        <h3 className="mb-2 text-sm font-semibold">Nariz</h3>
        <div className="grid items-end gap-3 md:grid-cols-[auto_1fr]">
          <Escala name="nariz_intensidad" label="Intensidad" />
          <Campo label="Descriptores"><input name="nariz_descriptores" className="input w-full" placeholder="Frutos rojos, especias, vainilla…" /></Campo>
        </div>
      </section>

      <section>
        <h3 className="mb-2 text-sm font-semibold">Boca</h3>
        <div className="flex flex-wrap gap-x-6 gap-y-3">
          <Escala name="boca_acidez" label="Acidez" />
          <Escala name="boca_taninos" label="Taninos" />
          <Escala name="boca_cuerpo" label="Cuerpo" />
          <Escala name="boca_alcohol" label="Alcohol" />
          <Escala name="persistencia" label="Persistencia" />
          <Escala name="equilibrio" label="Equilibrio" />
        </div>
        <Campo label="Descriptores" className="mt-3"><input name="boca_descriptores" className="input w-full" placeholder="Taninos maduros, final largo…" /></Campo>
      </section>

      <section>
        <h3 className="mb-2 text-sm font-semibold">Defectos</h3>
        <div className="flex flex-wrap gap-2">
          {DEFECTOS_CATA.map((d) => (
            <label key={d} className="cursor-pointer">
              <input type="checkbox" name="defectos" value={d} className="peer sr-only" />
              <span className="inline-block rounded-full border border-border px-3 py-1 text-sm peer-checked:border-destructive/50 peer-checked:bg-destructive/10 peer-checked:text-destructive peer-focus-visible:ring-2 peer-focus-visible:ring-primary/40">{et(d)}</span>
            </label>
          ))}
        </div>
      </section>

      <div className="grid items-end gap-3 md:grid-cols-[8rem_12rem_1fr]">
        <Campo label="Puntaje (0–100)"><input name="puntaje" inputMode="decimal" className="input w-full tabular-nums" /></Campo>
        <Campo label="Dictamen">
          <select name="dictamen" className="input w-full"><option value="">—</option>{DICTAMENES.map((x) => <option key={x} value={x}>{et(x)}</option>)}</select>
        </Campo>
        <Campo label="Notas / recomendación"><input name="notas" className="input w-full" placeholder="Listo para corte, falta oxigenar…" /></Campo>
      </div>
      <Enviar>Guardar cata</Enviar>
    </FormOffline>
  );
}
