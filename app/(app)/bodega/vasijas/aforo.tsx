import { litros, numero } from '@/lib/format';
import { Enviar } from '@/components/client';
import { guardarAforo } from '../acciones';

export type PuntoAforo = { altura_cm: number; litros: number };

// Tabla de aforo de una vasija (0046): convertir una medida, ver la curva y,
// para el enólogo, cargarla (pegada desde Excel) o calcularla como cilindro.
export function TablaAforo({
  vasijaId, capacidad, puntos, medida, alturaTotal, fechaAforo, origen, cm, resultado, errorConv, editable,
}: {
  vasijaId: string; capacidad: number; puntos: PuntoAforo[]; medida: 'altura' | 'vacio'; alturaTotal: number | null;
  fechaAforo: string | null; origen: string | null; cm: string | undefined; resultado: number | null; errorConv: string | null; editable: boolean;
}) {
  const hay = puntos.length > 1;
  const max = hay ? puntos[puntos.length - 1] : null;
  // Curva cm → litros, chica
  const W = 260, H = 120;
  const x = (c: number) => (max ? (c / Number(max.altura_cm)) * (W - 8) + 4 : 0);
  const y = (l: number) => (max ? H - 4 - (l / Math.max(Number(max.litros), 1)) * (H - 8) : 0);
  const camino = puntos.map((p, i) => `${i ? 'L' : 'M'}${x(Number(p.altura_cm)).toFixed(1)},${y(Number(p.litros)).toFixed(1)}`).join(' ');
  const textoPuntos = puntos.map((p) => `${Number(p.altura_cm)}\t${Number(p.litros)}`).join('\n');

  return (
    <div className="space-y-4 text-sm">
      {hay ? (
        <div className="flex flex-wrap items-start gap-6">
          <svg width={W} height={H} className="rounded border border-border bg-muted/50" role="img" aria-label="Curva de aforo: litros según la altura">
            <path d={camino} pathLength={1} className="svi-linea" fill="none" stroke="oklch(var(--wine-tinto))" strokeWidth={2} />
            {resultado !== null && cm && (() => {
              const h = medida === 'vacio' ? Number(alturaTotal) - Number(cm.replace(',', '.')) : Number(cm.replace(',', '.'));
              return <circle cx={x(h)} cy={y(resultado)} r={4} fill="oklch(var(--wine-blanco))" stroke="oklch(var(--card))" strokeWidth={2} />;
            })()}
          </svg>
          <div className="space-y-1">
            <div>{puntos.length} puntos, de {numero(puntos[0].altura_cm)} a {numero(max!.altura_cm)} cm ({litros(max!.litros)})</div>
            <div className="text-muted-foreground">
              Se mide {medida === 'vacio' ? `el vacío desde la boca (altura total ${numero(alturaTotal)} cm)` : 'la altura del líquido'}
              {fechaAforo && ` · aforada el ${fechaAforo.split('-').reverse().join('/')}`}{origen && ` · ${origen}`}
            </div>
            <form className="flex flex-wrap items-end gap-2 pt-2">
              <label className="flex flex-col gap-1">
                <span className="text-xs font-medium text-muted-foreground">{medida === 'vacio' ? 'Vacío medido (cm)' : 'Altura medida (cm)'}</span>
                <input name="cm" defaultValue={cm ?? ''} type="number" step="0.1" min="0" inputMode="decimal" className="input w-28" />
              </label>
              <button className="btn-sec">Convertir</button>
            </form>
            {resultado !== null && <div className="pt-1 text-lg font-semibold tabular-nums">{numero(cm)} cm = {litros(resultado)}</div>}
            {errorConv && <div className="pt-1 text-destructive">{errorConv}</div>}
          </div>
        </div>
      ) : (
        <p className="text-muted-foreground">Sin tabla de aforo. Con una tabla, en el inventario la varilla se carga en cm y el sistema la pasa a litros.</p>
      )}

      {editable && (
        <details className="rounded border border-border p-3">
          <summary className="cursor-pointer font-medium">{hay ? 'Reemplazar la tabla' : 'Cargar la tabla de aforo'}</summary>
          <div className="mt-3 grid gap-6 lg:grid-cols-2">
            <form action={guardarAforo} className="space-y-2">
              <input type="hidden" name="vasija_id" value={vasijaId} />
              <input type="hidden" name="modo" value="puntos" />
              <div className="font-medium">Pegar desde Excel o el certificado</div>
              <textarea name="puntos" rows={8} defaultValue={textoPuntos} placeholder={'cm\tlitros\n0\t0\n10\t310\n20\t625'} className="input w-full font-mono text-xs" />
              <p className="text-xs text-muted-foreground">Un renglón por punto: centímetros y litros (separados por tab, ; o espacio). Entre puntos se interpola.</p>
              <CamposComunes medida={medida} alturaTotal={alturaTotal} origen={origen} />
              <Enviar>Guardar tabla</Enviar>
            </form>
            <form action={guardarAforo} className="space-y-2">
              <input type="hidden" name="vasija_id" value={vasijaId} />
              <input type="hidden" name="modo" value="cilindro" />
              <div className="font-medium">Calcular un tanque cilíndrico vertical</div>
              <div className="flex flex-wrap gap-2">
                <label className="flex flex-col gap-1"><span className="text-xs text-muted-foreground">Diámetro interior (cm)</span><input name="diametro_cm" type="number" step="0.1" min="0" required className="input w-28" /></label>
                <label className="flex flex-col gap-1"><span className="text-xs text-muted-foreground">Altura útil (cm)</span><input name="altura_cm" type="number" step="0.1" min="0" required className="input w-28" /></label>
                <label className="flex flex-col gap-1"><span className="text-xs text-muted-foreground">Cada (cm)</span><input name="paso_cm" type="number" step="0.1" min="0.1" defaultValue={1} className="input w-20" /></label>
              </div>
              <p className="text-xs text-muted-foreground">
                Para un tanque de fondo plano: litros = π × (diámetro/2)² × altura / 1000. Capacidad de la vasija: {litros(capacidad)}.
                Fondos cónicos o tanques acostados: usar la tabla del aforador.
              </p>
              <CamposComunes medida={medida} alturaTotal={alturaTotal} origen={null} />
              <Enviar variante="secundario">Calcular y guardar</Enviar>
            </form>
          </div>
          {hay && (
            <form action={guardarAforo} className="mt-3">
              <input type="hidden" name="vasija_id" value={vasijaId} />
              <input type="hidden" name="modo" value="borrar" />
              <Enviar variante="peligro" confirmar="¿Borrar la tabla de aforo de esta vasija?">Borrar la tabla</Enviar>
            </form>
          )}
        </details>
      )}
    </div>
  );
}

function CamposComunes({ medida, alturaTotal, origen }: { medida: string; alturaTotal: number | null; origen: string | null }) {
  return (
    <div className="flex flex-wrap gap-2">
      <label className="flex flex-col gap-1">
        <span className="text-xs text-muted-foreground">Se mide</span>
        <select name="medida" defaultValue={medida} className="input">
          <option value="altura">Altura del líquido</option>
          <option value="vacio">Vacío desde la boca</option>
        </select>
      </label>
      <label className="flex flex-col gap-1"><span className="text-xs text-muted-foreground">Altura total (si es vacío)</span><input name="altura_total_cm" type="number" step="0.1" min="0" defaultValue={alturaTotal ?? ''} className="input w-28" /></label>
      <label className="flex flex-col gap-1"><span className="text-xs text-muted-foreground">Fecha del aforo</span><input name="fecha" type="date" className="input" /></label>
      <label className="flex flex-col gap-1"><span className="text-xs text-muted-foreground">Origen</span><input name="origen" defaultValue={origen ?? ''} placeholder="Certificado, aforador…" className="input w-40" /></label>
    </div>
  );
}
