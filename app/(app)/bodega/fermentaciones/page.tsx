import Link from 'next/link';
import { traerTodo } from '@/lib/traer-todo';
import { sesionBodega } from '@/lib/auth';
import { et, fecha, kg, litros, nf } from '@/lib/format';
import { Aviso } from '@/components/ui';
import { BOTON, Encabezado, Vacio, Panel } from '@/components/svi/pagina';
import { Grape } from 'lucide-react';
import { Sparkline, colorVino } from '@/components/bodega';
import { FormControl } from './form-control';

const dens = (n: number | string | null) => (n == null ? '—' : nf(Number(n), { minimumFractionDigits: 3, maximumFractionDigits: 4 }));
const horasDesde = (t: string | null) => (t ? Math.round((Date.now() - new Date(t).getTime()) / 3600000) : null);

export default async function Fermentaciones({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const sp = await searchParams;
  const { supabase, operaBodega } = await sesionBodega();
  const { data: ferm } = await supabase.from('v_fermentaciones').select('*').order('inicio', { ascending: true, nullsFirst: false });
  const F = ferm ?? [];
  const ids = F.map((f) => f.lote_id);
  const [{ data: ctrl }, { data: ex }] = await Promise.all([
    ids.length
      ? traerTodo<{ lote_id: string; fecha: string; densidad: number | null; temperatura: number | null }>(() => supabase.from('controles_fermentacion').select('lote_id,fecha,densidad,temperatura').in('lote_id', ids).order('fecha').order('id')).then((data) => ({ data }))
      : Promise.resolve({ data: [] as { lote_id: string; fecha: string; densidad: number | null; temperatura: number | null }[] }),
    ids.length ? supabase.from('v_existencias').select('lote_id,vasija_id,saldo').in('lote_id', ids).gt('saldo', 0) : Promise.resolve({ data: [] as { lote_id: string; vasija_id: string; saldo: number }[] }),
  ]);
  const vasIds = [...new Set((ex ?? []).map((e) => e.vasija_id))];
  const { data: vas } = vasIds.length ? await supabase.from('vasijas').select('id,codigo').in('id', vasIds) : { data: [] as { id: string; codigo: string }[] };
  const codigo = new Map((vas ?? []).map((v) => [v.id, v.codigo]));
  const serie = (lote: string, k: 'densidad' | 'temperatura') => (ctrl ?? []).filter((c) => c.lote_id === lote && c[k] != null).map((c) => Number(c[k]));

  return (
    <div className="font-svi">
      <Encabezado sobre="Bodega · Elaboración" titulo="Fermentaciones"
        bajada="Los lotes en mosto o fermentando, con su última medición. La curva de densidad muestra cómo baja el azúcar."
        acciones={<Link href="/bodega/vendimia" className={BOTON.borde}><Grape className="h-4 w-4" aria-hidden /> Vendimia</Link>} />
      <Aviso sp={sp} />
      {!F.length ? (
        <Panel><Vacio titulo="No hay lotes en elaboración" texto="Se crean al encubar la uva desde Vendimia." /></Panel>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {F.map((f) => {
            const h = horasDesde(f.ultimo_control);
            const d = serie(f.lote_id, 'densidad');
            const t = serie(f.lote_id, 'temperatura');
            const vasijas = (ex ?? []).filter((e) => e.lote_id === f.lote_id).map((e) => ({ id: e.vasija_id, codigo: codigo.get(e.vasija_id) ?? '?' }));
            return (
              <Panel key={f.lote_id}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <Link href={`/bodega/lotes/${f.lote_id}`} className="font-semibold link">
                      <span className="mr-2 inline-block h-2.5 w-2.5 rounded-full" style={{ background: colorVino(f.color) }} />
                      {f.codigo}{f.nombre && ` · ${f.nombre}`}
                    </Link>
                    <div className="text-xs text-muted-foreground">
                      {et(f.estado)} · {f.vasijas_codigos ?? 'sin vasija'} · {litros(f.litros)}{f.kg ? ` · ${kg(f.kg)} de uva` : ''}{f.inicio ? ` · desde ${fecha(f.inicio)}` : ''}
                      {f.propietario !== 'Bodega' && ` · de ${f.propietario}`}
                    </div>
                    <div className="text-xs text-muted-foreground">{f.composicion}</div>
                  </div>
                  <div data-no-comparar className={`text-right text-xs ${h != null && h > 24 ? 'font-medium text-warning-foreground' : 'text-muted-foreground'}`}>
                    {h == null ? 'Sin mediciones' : h < 1 ? 'Medido hace menos de 1 h' : `Último control hace ${h} h`}
                  </div>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-4 text-sm">
                  <div>
                    <div className="text-xs text-muted-foreground">Densidad</div>
                    <div className="flex items-center gap-3"><span className="text-lg font-semibold tabular-nums">{dens(f.densidad)}</span><Sparkline valores={d} titulo={`Densidad de ${f.codigo}: ${d.length} mediciones`} /></div>
                  </div>
                  <div>
                    <div className="text-xs text-muted-foreground">Temperatura</div>
                    <div className="flex items-center gap-3"><span className="text-lg font-semibold tabular-nums">{f.temperatura != null ? `${nf(Number(f.temperatura))} °C` : '—'}</span><Sparkline valores={t} color="oklch(var(--warning))" titulo={`Temperatura de ${f.codigo}: ${t.length} mediciones`} /></div>
                  </div>
                </div>
                {operaBodega && (
                  <details className="mt-3">
                    <summary className={`${BOTON.borde} cursor-pointer list-none`}>Cargar control</summary>
                    <div className="mt-3"><FormControl loteId={f.lote_id} vasijas={vasijas} volver="/bodega/fermentaciones" /></div>
                  </details>
                )}
              </Panel>
            );
          })}
        </div>
      )}
    </div>
  );
}
