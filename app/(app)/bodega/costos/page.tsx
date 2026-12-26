import { traerTodo } from '@/lib/traer-todo';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { sesionBodega } from '@/lib/auth';
import { et, fecha, hoy, litros, pesos, nf } from '@/lib/format';
import { Aviso, Vacio } from '@/components/ui';
import { Enviar, ExportarCSV } from '@/components/client';
import type { CostoLote } from '@/lib/costos-bodega';
import { borrarPrecioUvaPropia, borrarTarifaCosto, guardarDepositoInsumosBodega, guardarPrecioUvaPropia, guardarTarifaCosto } from '../acciones';
import { Encabezado, Panel } from '@/components/svi/pagina';
import { Kpi } from '@/components/svi/kpi';
import { tonoEstado } from '@/components/svi/tonos';
import { Insignia } from '@/components/svi/insignias';
import { TablaApilada } from '@/components/svi/tabla-apilada';
import { Campo } from '@/components/svi/hoja';

type CostoEmb = {
  embotellado_id: string; codigo: string; fecha: string; lote_id: string; lote_codigo: string; producto_nombre: string;
  formato_ml: number; botellas: number; litros: number; costo_vino: number; costo_litro: number | null; costo_botella: number | null; incompleto: boolean;
};

const CONCEPTOS = ['origen', 'insumos', 'elaboracion', 'guarda', 'financiero', 'otros'] as const;
const pl = (n: number | null | undefined) => (n == null ? '—' : `${pesos(n)}/L`);

export default async function CostosBodega({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; tab?: string; hasta?: string }> }) {
  const sp = await searchParams;
  const { supabase, interno } = await sesionBodega();
  if (!interno) redirect('/bodega');
  const tab = sp.tab === 'embotellados' || sp.tab === 'config' ? sp.tab : 'lotes';
  const hasta = sp.hasta && /^\d{4}-\d{2}-\d{2}$/.test(sp.hasta) ? sp.hasta : hoy();

  const tabs = (
    <div className="mb-4 flex flex-wrap gap-2">
      <Link href="/bodega/costos" className={tab === 'lotes' ? 'btn' : 'btn-sec'}>Lotes</Link>
      <Link href="/bodega/costos?tab=embotellados" className={tab === 'embotellados' ? 'btn' : 'btn-sec'}>Vino embotellado</Link>
      <Link href="/bodega/costos?tab=config" className={tab === 'config' ? 'btn' : 'btn-sec'}>Tarifas y precios</Link>
    </div>
  );
  const header = (
    <Encabezado sobre="Bodega · Gestión"
      titulo="Costos de bodega"
      bajada="Costo por litro de cada lote de vino propio: origen (uva o vino), insumos enológicos, elaboración, guarda y costo financiero. Lo ve solo la administración. Los insumos secos se suman en Costos de la Red."
    />
  );

  if (tab === 'config') {
    const [{ data: tarifas }, { data: uvas }, { data: cfg }, { data: deps }] = await Promise.all([
      supabase.from('tarifas_costo_bodega').select('*').order('vigente_desde', { ascending: false }),
      supabase.from('costos_uva_propia').select('*').order('campania', { ascending: false }).order('varietal'),
      supabase.from('config_costos_bodega').select('deposito_insumos_id').maybeSingle(),
      supabase.from('depositos').select('id,nombre,activo').order('nombre'),
    ]);
    const vigente = (tarifas ?? []).find((t) => t.vigente_desde <= hoy());
    return (
      <>
        {header}
        <Aviso sp={sp} />
        {tabs}
        <div className="grid gap-6 xl:grid-cols-2">
          <Panel titulo="Tarifas de elaboración, guarda y costo financiero">
            <p className="mb-3 text-sm text-muted-foreground">
              Cada tarifa rige desde su fecha hasta la siguiente. La elaboración se cobra por kg de uva encubada; la guarda, por litro por mes según
              la vasija (la de barrica incluye su amortización); el costo financiero es la tasa anual sobre el costo acumulado del lote mientras está guardado.
            </p>
            <form action={guardarTarifaCosto} className="grid gap-3 md:grid-cols-3">
              <Campo etiqueta="Rige desde *"><input name="vigente_desde" type="date" required defaultValue={hoy()} className="input w-full" /></Campo>
              <Campo etiqueta="Elaboración ($/kg uva)"><input name="elaboracion_kg" type="number" step="any" min={0} defaultValue={vigente?.elaboracion_kg ?? ''} className="input w-full" /></Campo>
              <Campo etiqueta="Tasa anual (%)" ayuda="Costo del capital inmovilizado"><input name="tasa_anual" type="number" step="any" min={0} defaultValue={vigente?.tasa_anual ?? ''} className="input w-full" /></Campo>
              <Campo etiqueta="Guarda en tanque ($/L/mes)"><input name="guarda_litro_mes" type="number" step="any" min={0} defaultValue={vigente?.guarda_litro_mes ?? ''} className="input w-full" /></Campo>
              <Campo etiqueta="Guarda en barrica ($/L/mes)"><input name="guarda_barrica_litro_mes" type="number" step="any" min={0} defaultValue={vigente?.guarda_barrica_litro_mes ?? ''} className="input w-full" /></Campo>
              <Campo etiqueta="Notas"><input name="notas" className="input w-full" /></Campo>
              <div className="md:col-span-3"><Enviar>Guardar tarifa</Enviar></div>
            </form>
            {!!tarifas?.length && (
              <div className="mt-4">
                <TablaApilada>
                  <thead><tr><th>Desde</th><th className="text-right">Elab. $/kg</th><th className="text-right">Tanque $/L/mes</th><th className="text-right">Barrica $/L/mes</th><th className="text-right">Tasa</th><th></th></tr></thead>
                  <tbody>
                    {tarifas.map((t) => (
                      <tr key={t.id}>
                        <td>{fecha(t.vigente_desde)}{t.id === vigente?.id && <span className="ml-1"><Insignia tono="ok">vigente</Insignia></span>}</td>
                        <td className="text-right tabular-nums">{pesos(t.elaboracion_kg)}</td>
                        <td className="text-right tabular-nums">{pesos(t.guarda_litro_mes)}</td>
                        <td className="text-right tabular-nums">{pesos(t.guarda_barrica_litro_mes)}</td>
                        <td className="text-right tabular-nums">{nf(Number(t.tasa_anual))} %</td>
                        <td>
                          <form action={borrarTarifaCosto}><input type="hidden" name="id" value={t.id} /><Enviar variante="secundario" confirmar="¿Borrar esta tarifa? Los costos se recalculan con las demás.">Borrar</Enviar></form>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </TablaApilada>
              </div>
            )}
          </Panel>

          <div className="space-y-6">
            <Panel titulo="Precio de la uva propia">
              <p className="mb-3 text-sm text-muted-foreground">
                Por kg y por campaña. Sin varietal vale para todos; con varietal, solo para ese. La uva comprada toma el precio de la liquidación
                (o, mientras no se liquida, el del acuerdo).
              </p>
              <form action={guardarPrecioUvaPropia} className="grid gap-3 md:grid-cols-4">
                <Campo etiqueta="Campaña *"><input name="campania" type="number" required defaultValue={new Date().getFullYear()} className="input w-full" /></Campo>
                <Campo etiqueta="Varietal" className="md:col-span-2"><input name="varietal" className="input w-full" placeholder="Todos" /></Campo>
                <Campo etiqueta="$ por kg *"><input name="precio_kg" type="number" step="any" min={0} required className="input w-full" /></Campo>
                <div className="md:col-span-4"><Enviar>Guardar precio</Enviar></div>
              </form>
              {!!uvas?.length && (
                <div className="mt-4">
                  <TablaApilada>
                    <thead><tr><th>Campaña</th><th>Varietal</th><th className="text-right">$/kg</th><th></th></tr></thead>
                    <tbody>
                      {uvas.map((u) => (
                        <tr key={`${u.campania}-${u.varietal}`}>
                          <td>{u.campania}</td>
                          <td>{u.varietal || 'Todos'}</td>
                          <td className="text-right tabular-nums">{pesos(u.precio_kg)}</td>
                          <td>
                            <form action={borrarPrecioUvaPropia}>
                              <input type="hidden" name="campania" value={u.campania} /><input type="hidden" name="varietal" value={u.varietal} />
                              <Enviar variante="secundario">Borrar</Enviar>
                            </form>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </TablaApilada>
                </div>
              )}
            </Panel>

            <Panel titulo="Depósito de insumos de bodega">
              <form action={guardarDepositoInsumosBodega} className="flex flex-wrap items-end gap-3">
                <Campo etiqueta="Depósito" ayuda="De acá se descuentan los insumos enológicos que se usan" className="min-w-64 flex-1">
                  <select name="deposito_id" defaultValue={cfg?.deposito_insumos_id ?? ''} className="input w-full">
                    <option value="">Ninguno (no descuenta stock)</option>
                    {(deps ?? []).filter((d) => d.activo || d.id === cfg?.deposito_insumos_id).map((d) => <option key={d.id} value={d.id}>{d.nombre}</option>)}
                  </select>
                </Campo>
                <Enviar>Guardar</Enviar>
              </form>
              <p className="mt-2 text-xs text-muted-foreground">
                Los insumos enológicos se dan de alta en <Link href="/insumos?ambito=bodega" className="link">Insumos</Link> con una categoría de bodega; su costo
                es el que tienen cargado ahí.
              </p>
            </Panel>
          </div>
        </div>
      </>
    );
  }

  if (tab === 'embotellados') {
    const { data, error } = await supabase.rpc('costos_embotellados');
    const filas = (data ?? []) as CostoEmb[];
    return (
      <>
        {header}
        <Aviso sp={sp} />
        {tabs}
        {error && <p className="mb-4 text-sm text-destructive">{error.message}</p>}
        <Panel titulo="Costo del vino de cada embotellado" accion={
          <ExportarCSV nombre="costo-vino-embotellado" filas={filas.map((e) => ({ Codigo: e.codigo, Fecha: e.fecha, Lote: e.lote_codigo, Producto: e.producto_nombre, Botellas: e.botellas, Litros: e.litros, Costo_vino: e.costo_vino, Costo_litro: e.costo_litro ?? '', Costo_botella: e.costo_botella ?? '' }))} />
        }>
          <p className="mb-3 text-sm text-muted-foreground">
            Es el costo del vino que salió del lote al embotellar, sin insumos secos ni fraccionamiento. En <Link href="/costos" className="link">Costos</Link> de la Red
            aparece como sugerencia para el renglón “Vino” del producto: el costo del producto lo actualizás vos.
          </p>
          {!filas.length ? <Vacio>Todavía no hay embotellados registrados.</Vacio> : (
            <TablaApilada>
              <thead><tr><th>Lote de botella</th><th>Fecha</th><th>Lote de vino</th><th>Producto</th><th className="text-right">Botellas</th><th className="text-right">Litros</th><th className="text-right">Costo del vino</th><th className="text-right">Por litro</th><th className="text-right">Por botella</th></tr></thead>
              <tbody>
                {filas.map((e) => (
                  <tr key={e.embotellado_id}>
                    <td><Link href={`/bodega/embotellados/${e.embotellado_id}`} className="link font-medium">{e.codigo}</Link></td>
                    <td>{fecha(e.fecha)}</td>
                    <td><Link href={`/bodega/lotes/${e.lote_id}`} className="link">{e.lote_codigo}</Link></td>
                    <td>{e.producto_nombre}</td>
                    <td className="text-right tabular-nums">{nf(Number(e.botellas))}</td>
                    <td className="text-right tabular-nums">{litros(e.litros)}</td>
                    <td className="text-right tabular-nums">{pesos(e.costo_vino)}</td>
                    <td className="text-right tabular-nums">{pl(e.costo_litro)}</td>
                    <td className="text-right font-medium tabular-nums">{pesos(e.costo_botella)}{e.incompleto && <span className="ml-1"><Insignia tono="alerta">incompleto</Insignia></span>}</td>
                  </tr>
                ))}
              </tbody>
            </TablaApilada>
          )}
        </Panel>
      </>
    );
  }

  // en tandas: con más de 1000 lotes la lista y los totales quedaban cortados sin aviso
  let filas: CostoLote[] = [];
  let error: { message: string } | null = null;
  try {
    filas = await traerTodo<CostoLote>(() => supabase.rpc('costos_lotes', { p_hasta: hasta }).order('codigo').order('lote_id'));
  } catch (e) {
    error = { message: (e as Error).message };
  }
  const tot = (k: (typeof CONCEPTOS)[number] | 'total' | 'litros') => filas.reduce((s, f) => s + Number(f[k]), 0);
  const incompletos = filas.filter((f) => f.incompleto);
  return (
    <>
      {header}
      <Aviso sp={sp} />
      {tabs}
      {error && <p className="mb-4 text-sm text-destructive">{error.message}</p>}
      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi etiqueta="Vino propio en bodega" valor={litros(tot('litros'))} detalle={`${filas.length} lotes`} />
        <Kpi etiqueta="Costo acumulado" valor={pesos(tot('total'))} detalle={`al ${fecha(hasta)}`} />
        <Kpi etiqueta="Costo medio" valor={pl(tot('litros') ? tot('total') / tot('litros') : null)} />
        <Kpi etiqueta="Lotes sin costo completo" valor={incompletos.length} detalle="falta el precio de origen o de un insumo" tono={incompletos.length ? 'peligro' : 'ok'} />
      </div>
      <Panel
        titulo="Costo por lote"
        accion={
          <div className="flex items-center gap-2">
            <form className="flex items-center gap-2 text-sm">
              <span>Al</span><input name="hasta" type="date" defaultValue={hasta} max={hoy()} className="input py-1" />
              <button className="btn-sec">Ver</button>
            </form>
            <ExportarCSV nombre={`costo-lotes-${hasta}`} filas={filas.map((f) => ({ Lote: f.codigo, Nombre: f.nombre ?? '', Estado: et(f.estado), Litros: f.litros, Origen: f.origen, Insumos: f.insumos, Elaboracion: f.elaboracion, Guarda: f.guarda, Financiero: f.financiero, Otros: f.otros, Total: f.total, Costo_litro: f.costo_litro ?? '', Incompleto: f.incompleto ? 'Sí' : '' }))} />
          </div>
        }
      >
        {!filas.length ? <Vacio>No hay vino propio en la bodega a esa fecha.</Vacio> : (
          <TablaApilada>
            <thead>
              <tr>
                <th>Lote</th><th>Estado</th><th className="text-right">Litros</th>
                {CONCEPTOS.map((c) => <th key={c} className="text-right">{et(`costo_${c}`)}</th>)}
                <th className="text-right">Total</th><th className="text-right">$/L</th>
              </tr>
            </thead>
            <tbody>
              {filas.map((f) => (
                <tr key={f.lote_id}>
                  <td><Link href={`/bodega/lotes/${f.lote_id}#costo`} className="link font-medium">{f.codigo}</Link>{f.nombre && <span className="ml-1 text-xs text-muted-foreground">{f.nombre}</span>}</td>
                  <td><Insignia tono={tonoEstado(f.estado)}>{et(f.estado)}</Insignia></td>
                  <td className="text-right tabular-nums">{litros(f.litros)}</td>
                  {CONCEPTOS.map((c) => <td key={c} className="text-right tabular-nums">{Number(f[c]) ? pesos(f[c]) : '—'}</td>)}
                  <td className="text-right tabular-nums">{pesos(f.total)}</td>
                  <td className="text-right font-medium tabular-nums">{pl(f.costo_litro)}{f.incompleto && <span className="ml-1"><Insignia tono="alerta">incompleto</Insignia></span>}</td>
                </tr>
              ))}
            </tbody>
          </TablaApilada>
        )}
        <p className="mt-3 text-xs text-muted-foreground">
          “Incompleto”: entró vino sin precio de origen (cargalo en la ficha del lote), uva sin precio (Tarifas y precios o el acuerdo) o un insumo sin costo.
          Las mermas no bajan el costo: suben el costo por litro.
        </p>
      </Panel>
    </>
  );
}
