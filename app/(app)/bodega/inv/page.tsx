import Link from 'next/link';
import { sesionBodega } from '@/lib/auth';
import { et, fecha, hoy, litros, numero } from '@/lib/format';
import { Vacio } from '@/components/ui';
import { ExportarCSV } from '@/components/client';
import { Encabezado, Panel } from '@/components/svi/pagina';
import { TablaApilada } from '@/components/svi/tabla-apilada';
import { Campo } from '@/components/svi/hoja';

// Informe para el INV (0047): borrador de la declaración de existencias y movimientos.
type Grupo = {
  establecimiento_id: string; establecimiento: string; inscripcion_inv: string | null; tipo_establecimiento: string;
  color: string; tenedor: 'propio' | 'terceros'; propietario: string | null;
  inicial: number; conceptos: Record<string, number>; final: number;
};
type Informe = {
  desde: string; hasta: string; grupos: Grupo[];
  despachos: { numero: number; fecha: string; motivo: string | null; lotes: string; color: string | null; propietario: string; establecimiento: string; litros: number }[];
  fraccionamientos: { codigo: string; fecha: string; lote: string; color: string | null; producto: string; botellas: number; formato_ml: number; litros_envasados: number; litros_usados: number; lote_etiqueta: string | null }[];
  cosecha: { campania: number; varietal: string; regimen: string; productor: string; pesadas: number; kg: number; brix: number | null }[];
};

// Columnas del informe: cada una suma uno o más conceptos de la base (con signo)
const COLUMNAS: { k: string; t: string; c: string[] }[] = [
  { k: 'elaboracion', t: 'Elaboración', c: ['elaboracion'] },
  { k: 'ingreso', t: 'Ingresos (compra)', c: ['ingreso', 'saldo_inicial'] },
  { k: 'traslado_entrada', t: 'Traslados recibidos', c: ['traslado_entrada'] },
  { k: 'traslado_salida', t: 'Traslados enviados', c: ['traslado_salida'] },
  { k: 'cambio_dueno', t: 'Cambio de dueño', c: ['cambio_dueno_entrada', 'cambio_dueno_salida'] },
  { k: 'reclasificacion', t: 'Cortes entre colores', c: ['reclasificacion_entrada', 'reclasificacion_salida'] },
  { k: 'despacho', t: 'Despachos a granel', c: ['despacho'] },
  { k: 'fraccionamiento', t: 'Fraccionado', c: ['fraccionamiento'] },
  { k: 'merma', t: 'Mermas', c: ['merma'] },
  { k: 'inventario', t: 'Inventario y ajustes', c: ['inventario', 'ajuste'] },
];
const valor = (g: Grupo, c: string[]) => c.reduce((s, k) => s + Number(g.conceptos[k] ?? 0), 0);
const firmado = (n: number) => (n === 0 ? '—' : `${n > 0 ? '+' : ''}${numero(n)}`);

export default async function InformeInv({ searchParams }: { searchParams: Promise<{ desde?: string; hasta?: string }> }) {
  const sp = await searchParams;
  const { supabase } = await sesionBodega();
  const h = hoy();
  const valida = (d?: string) => (d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : null);
  // Por defecto el mes anterior completo
  const primero = new Date(`${h.slice(0, 7)}-01T12:00:00`);
  const finAnt = new Date(primero.getTime() - 864e5).toISOString().slice(0, 10);
  const desde = valida(sp.desde) ?? `${finAnt.slice(0, 7)}-01`;
  const hasta = valida(sp.hasta) ?? finAnt;
  const { data, error } = await supabase.rpc('informe_inv', { p_desde: desde, p_hasta: hasta });
  const inf = data as Informe | null;
  const grupos = inf?.grupos ?? [];
  const usadas = COLUMNAS.filter((c) => grupos.some((g) => valor(g, c.c) !== 0));
  const total = (f: (g: Grupo) => number) => grupos.reduce((s, g) => s + f(g), 0);
  const sinInscripcion = [...new Set(grupos.filter((g) => !g.inscripcion_inv && g.tipo_establecimiento === 'propio').map((g) => g.establecimiento))];

  const anio = Number(h.slice(0, 4));
  const rapidos = [
    { t: 'Mes anterior', d: `${finAnt.slice(0, 7)}-01`, a: finAnt },
    { t: 'Este mes', d: `${h.slice(0, 7)}-01`, a: h },
    { t: `Año ${anio}`, d: `${anio}-01-01`, a: h },
    { t: `Año ${anio - 1}`, d: `${anio - 1}-01-01`, a: `${anio - 1}-12-31` },
  ];
  const nombre = `inv-${desde}-a-${hasta}`;

  return (
    <>
      <Encabezado sobre="Bodega · Gestión"
        titulo="Informe para el INV"
        bajada="Existencias y movimientos del período por establecimiento, color y tenedor, listos para pasar a la declaración. Es un borrador: controlalo contra el formulario vigente antes de presentarlo."
        acciones={inf && (
          <ExportarCSV
            nombre={nombre}
            filas={grupos.map((g) => ({
              Establecimiento: g.establecimiento, Inscripcion_INV: g.inscripcion_inv ?? '', Color: g.color, Tenedor: g.tenedor === 'propio' ? 'Propio' : `Terceros: ${g.propietario ?? ''}`,
              Existencia_inicial: g.inicial,
              ...Object.fromEntries(COLUMNAS.map((c) => [c.t.replace(/ /g, '_'), valor(g, c.c)])),
              Existencia_final: g.final,
            }))}
          />
        )}
      />

      <Panel className="mb-6">
        <form className="flex flex-wrap items-end gap-3 text-sm">
          <Campo etiqueta="Desde"><input type="date" name="desde" defaultValue={desde} className="input" /></Campo>
          <Campo etiqueta="Hasta"><input type="date" name="hasta" defaultValue={hasta} className="input" /></Campo>
          <button className="btn-sec">Ver</button>
          <span className="flex flex-wrap gap-2">
            {rapidos.map((r) => (
              <Link key={r.t} href={`/bodega/inv?desde=${r.d}&hasta=${r.a}`} className={`rounded-full border px-3 py-1 ${r.d === desde && r.a === hasta ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card'}`}>{r.t}</Link>
            ))}
          </span>
        </form>
      </Panel>

      {error || !inf ? (
        <Vacio>No se pudo armar el informe: {error?.message}</Vacio>
      ) : (
        <>
          {sinInscripcion.length > 0 && (
            <div className="mb-4 rounded-lg border border-warning/40 bg-warning/15 px-4 py-3 text-sm text-warning-foreground">
              Sin número de inscripción INV: {sinInscripcion.join(', ')}. Cargalo en <Link href="/bodega/establecimientos" className="link">Establecimientos</Link>.
            </div>
          )}

          <Panel titulo={`Existencias y movimientos del ${fecha(desde)} al ${fecha(hasta)} (litros)`} className="mb-6">
            {!grupos.length ? (
              <Vacio>Sin vino en el período.</Vacio>
            ) : (
              <div className="overflow-x-auto">
                <TablaApilada>
                  <thead>
                    <tr>
                      <th>Establecimiento</th><th>Color</th><th>Tenedor</th><th className="text-right">Existencia inicial</th>
                      {usadas.map((c) => <th key={c.k} className="text-right">{c.t}</th>)}
                      <th className="text-right">Existencia final</th>
                    </tr>
                  </thead>
                  <tbody>
                    {grupos.map((g) => (
                      <tr key={`${g.establecimiento_id}-${g.color}-${g.propietario}`}>
                        <td><span className="font-medium">{g.establecimiento}</span>{g.inscripcion_inv && <span className="text-muted-foreground"> · INV {g.inscripcion_inv}</span>}</td>
                        <td>{g.color === 'sin_color' ? 'Sin color' : et(g.color)}</td>
                        <td>{g.tenedor === 'propio' ? 'Propio' : <>Terceros: {g.propietario}</>}</td>
                        <td className="text-right tabular-nums">{numero(g.inicial)}</td>
                        {usadas.map((c) => {
                          const n = valor(g, c.c);
                          return <td key={c.k} className={`text-right tabular-nums ${n > 0 ? 'text-success' : n < 0 ? 'text-destructive' : 'text-muted-foreground'}`}>{firmado(n)}</td>;
                        })}
                        <td className="text-right font-medium tabular-nums">{numero(g.final)}</td>
                      </tr>
                    ))}
                    <tr className="border-t-2 font-semibold">
                      <td colSpan={3}>Total</td>
                      <td className="text-right tabular-nums">{numero(total((g) => Number(g.inicial)))}</td>
                      {usadas.map((c) => <td key={c.k} className="text-right tabular-nums">{firmado(total((g) => valor(g, c.c)))}</td>)}
                      <td className="text-right tabular-nums">{numero(total((g) => Number(g.final)))}</td>
                    </tr>
                  </tbody>
                </TablaApilada>
              </div>
            )}
            <ul className="mt-3 list-disc space-y-0.5 pl-5 text-xs text-muted-foreground">
              <li>Solo movimientos confirmados; los anulados no cuentan. Existencia inicial + movimientos = existencia final en cada renglón.</li>
              <li>Elaboración = uva encubada (propia, comprada o de terceros). Ingresos = vino comprado a granel y saldos iniciales cargados en el período.</li>
              <li>Traslados = vino que pasó a otro establecimiento; cambio de dueño = vino que pasó de la bodega a un tercero o al revés; cortes entre colores = vino de un color que entró a un corte de otro.</li>
              <li>El color es el del lote. El paso de mosto a vino no se distingue: si el formulario lo pide por separado, avisá y lo sumamos.</li>
            </ul>
          </Panel>

          <Panel titulo="Despachos a granel" className="mb-6">
            {!inf.despachos.length ? <Vacio>Sin despachos en el período.</Vacio> : (
              <>
                <div className="mb-2 flex justify-end">
                  <ExportarCSV nombre={`${nombre}-despachos`} filas={inf.despachos.map((d) => ({ Fecha: d.fecha, Movimiento: d.numero, Establecimiento: d.establecimiento, Lotes: d.lotes, Color: d.color ?? '', Duenio: d.propietario, Litros: d.litros, Motivo: d.motivo ?? '' }))} />
                </div>
                <TablaApilada>
                  <thead><tr><th>Fecha</th><th>Nº</th><th>Establecimiento</th><th>Lotes</th><th>Color</th><th>Dueño</th><th>Destino / motivo</th><th className="text-right">Litros</th></tr></thead>
                  <tbody>
                    {inf.despachos.map((d) => (
                      <tr key={d.numero}>
                        <td>{fecha(d.fecha)}</td>
                        <td><Link href={`/bodega/movimientos?n=${d.numero}`} className="link">{d.numero}</Link></td>
                        <td>{d.establecimiento}</td><td>{d.lotes}</td><td>{d.color ? et(d.color) : '—'}</td><td>{d.propietario}</td>
                        <td className="text-muted-foreground">{d.motivo ?? '—'}</td>
                        <td className="text-right tabular-nums">{litros(d.litros)}</td>
                      </tr>
                    ))}
                  </tbody>
                </TablaApilada>
              </>
            )}
          </Panel>

          <Panel titulo="Fraccionamiento (embotellado)" className="mb-6">
            {!inf.fraccionamientos.length ? <Vacio>Sin embotellados en el período.</Vacio> : (
              <>
                <div className="mb-2 flex justify-end">
                  <ExportarCSV nombre={`${nombre}-fraccionamiento`} filas={inf.fraccionamientos.map((b) => ({ Fecha: b.fecha, Lote_botella: b.codigo, Etiqueta: b.lote_etiqueta ?? '', Lote_vino: b.lote, Color: b.color ?? '', Producto: b.producto, Botellas: b.botellas, Formato_ml: b.formato_ml, Litros_envasados: b.litros_envasados, Litros_usados: b.litros_usados }))} />
                </div>
                <TablaApilada>
                  <thead><tr><th>Fecha</th><th>Lote de botella</th><th>Lote de vino</th><th>Producto</th><th className="text-right">Botellas</th><th className="text-right">Formato</th><th className="text-right">Litros envasados</th><th className="text-right">Litros usados</th></tr></thead>
                  <tbody>
                    {inf.fraccionamientos.map((b) => (
                      <tr key={b.codigo}>
                        <td>{fecha(b.fecha)}</td><td>{b.codigo}{b.lote_etiqueta && <span className="text-muted-foreground"> · {b.lote_etiqueta}</span>}</td>
                        <td>{b.lote}</td><td>{b.producto}</td>
                        <td className="text-right tabular-nums">{numero(b.botellas)}</td><td className="text-right tabular-nums">{b.formato_ml} ml</td>
                        <td className="text-right tabular-nums">{litros(b.litros_envasados)}</td><td className="text-right tabular-nums">{litros(b.litros_usados)}</td>
                      </tr>
                    ))}
                  </tbody>
                </TablaApilada>
              </>
            )}
          </Panel>

          <Panel titulo="Uva recibida (cosecha)">
            {!inf.cosecha.length ? <Vacio>Sin uva recibida en el período.</Vacio> : (
              <>
                <div className="mb-2 flex justify-end">
                  <ExportarCSV nombre={`${nombre}-cosecha`} filas={inf.cosecha.map((c) => ({ Campania: c.campania, Varietal: c.varietal, Regimen: c.regimen, Productor: c.productor, Pesadas: c.pesadas, Kg: c.kg, Brix: c.brix ?? '' }))} />
                </div>
                <TablaApilada>
                  <thead><tr><th>Campaña</th><th>Varietal</th><th>Régimen</th><th>Productor</th><th className="text-right">Pesadas</th><th className="text-right">Kg</th><th className="text-right">°Brix prom.</th></tr></thead>
                  <tbody>
                    {inf.cosecha.map((c, i) => (
                      <tr key={i}>
                        <td>{c.campania}</td><td>{c.varietal}</td><td>{et(c.regimen)}</td><td>{c.productor}</td>
                        <td className="text-right tabular-nums">{c.pesadas}</td><td className="text-right tabular-nums">{numero(c.kg)}</td>
                        <td className="text-right tabular-nums">{c.brix ?? '—'}</td>
                      </tr>
                    ))}
                    <tr className="border-t-2 font-semibold"><td colSpan={5}>Total</td><td className="text-right tabular-nums">{numero(inf.cosecha.reduce((s, c) => s + Number(c.kg), 0))}</td><td /></tr>
                  </tbody>
                </TablaApilada>
              </>
            )}
          </Panel>
        </>
      )}
    </>
  );
}
