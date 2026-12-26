import { sesion } from '@/lib/auth';
import { CANALES, et, fecha, hoy, pesos } from '@/lib/format';
import { Aviso, Vacio } from '@/components/ui';
import { Enviar, ExportarCSV } from '@/components/client';
import { crearProductoCompetencia, registrarRelevamiento } from '../acciones';
import { Encabezado, Panel } from '@/components/svi/pagina';
import { TablaApilada } from '@/components/svi/tabla-apilada';
import { Campo } from '@/components/svi/hoja';

export default async function Competencia({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const sp = await searchParams;
  const { supabase, interno } = await sesion();
  const [{ data: comp }, { data: rel }, { data: pcs }, { data: competidores }, { data: productos }, { data: ds }] = await Promise.all([
    supabase.from('v_competencia').select('*').order('producto_propio').order('competidor'),
    supabase.from('relevamientos_precio').select('*, productos_competencia(nombre, competidores(nombre)), distribuidores(razon_social)').order('fecha', { ascending: false }).limit(50),
    supabase.from('productos_competencia').select('id,nombre,competidores(nombre)').eq('activo', true).order('nombre'),
    supabase.from('competidores').select('id,nombre').order('nombre'),
    supabase.from('productos').select('id,nombre').eq('activo', true).order('nombre'),
    supabase.from('distribuidores').select('id,razon_social').order('razon_social'),
  ]);

  return (
    <>
      <Encabezado sobre={interno ? 'Red · Ventas' : 'Comercial'}
        titulo="Precios de la competencia"
        bajada={interno ? 'Relevamientos de góndola y vinoteca cargados por vos y tus distribuidores, contra tu precio sugerido al público' : 'Cargá los precios que ves en el mercado (y los productos que no estén en la lista): nos ayuda a mantener competitivos tus precios'}
        acciones={interno ? <ExportarCSV nombre="competencia" filas={(comp ?? []).map((c) => ({ 'Producto propio': c.producto_propio ?? '', Competidor: c.competidor, Producto: c.producto, 'Ultimo precio': c.ultimo_precio ?? '', Fecha: c.ultima_fecha ?? '', 'Variacion %': c.variacion_pct ?? '', 'Nuestro precio': c.nuestro_precio ?? '', 'Brecha %': c.brecha_pct ?? '' }))} /> : undefined}
      />
      <Aviso sp={sp} />
      <Panel titulo="Comparativo (precio al público)">
        <TablaApilada>
          <thead><tr><th>Tu producto</th><th>Competidor</th><th>Producto</th><th className="num">Último precio</th><th>Fecha / lugar</th><th className="num">Anterior</th><th className="num">Variación</th>{interno && <th className="num">Tu sugerido</th>}{interno && <th className="num">Brecha</th>}</tr></thead>
          <tbody>
            {comp?.map((c) => (
              <tr key={c.id}>
                <td className="font-medium">{c.producto_propio ?? '—'}</td>
                <td>{c.competidor}</td>
                <td>{c.producto}<div className="text-xs text-muted-foreground">{[c.varietal, c.segmento].filter(Boolean).join(' · ')}</div></td>
                <td className="num">{pesos(c.ultimo_precio)}</td>
                <td className="text-xs">{fecha(c.ultima_fecha)}<div className="text-muted-foreground">{c.ultima_localidad}</div></td>
                <td className="num text-muted-foreground">{pesos(c.precio_anterior)}</td>
                <td className={`num ${c.variacion_pct > 0 ? 'text-warning-foreground' : c.variacion_pct < 0 ? 'text-success' : ''}`}>{c.variacion_pct === null ? '—' : `${c.variacion_pct > 0 ? '+' : ''}${c.variacion_pct}%`}</td>
                {interno && <td className="num">{pesos(c.nuestro_precio)}</td>}
                {interno && (
                  <td className={`num font-medium ${c.brecha_pct > 10 ? 'text-destructive' : c.brecha_pct < -10 ? 'text-info' : ''}`}>
                    {c.brecha_pct === null ? '—' : `${c.brecha_pct > 0 ? '+' : ''}${c.brecha_pct}%`}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </TablaApilada>
        {!comp?.length && <Vacio>Todavía no hay productos de la competencia cargados.</Vacio>}
        {interno && <p className="mt-3 text-xs text-muted-foreground">Brecha = cuánto más caro (+) o más barato (−) está tu precio sugerido al público respecto del último relevado. Se compara contra la lista marcada como “base”.</p>}
      </Panel>

      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <Panel titulo="Cargar un precio relevado">
          <form action={registrarRelevamiento} className="grid gap-3 sm:grid-cols-2">
            <Campo etiqueta="Producto de la competencia *" className="sm:col-span-2">
              <select name="producto_competencia_id" required className="input w-full">
                <option value="">Elegí…</option>
                {pcs?.map((p) => <option key={p.id} value={p.id}>{(p.competidores as unknown as { nombre: string })?.nombre} — {p.nombre}</option>)}
              </select>
            </Campo>
            <Campo etiqueta="Precio *"><input name="precio" type="number" step="0.01" min={1} required className="input w-full" /></Campo>
            <Campo etiqueta="Tipo de precio">
              <select name="tipo_precio" className="input w-full"><option value="publico">Al público</option><option value="mayorista">Mayorista</option><option value="distribuidor">Distribuidor</option></select>
            </Campo>
            <Campo etiqueta="Canal"><select name="canal" className="input w-full">{CANALES.map((c) => <option key={c} value={c}>{et(c)}</option>)}</select></Campo>
            <Campo etiqueta="Fecha"><input type="date" name="fecha" defaultValue={hoy()} className="input w-full" /></Campo>
            <Campo etiqueta="Localidad"><input name="localidad" className="input w-full" /></Campo>
            <Campo etiqueta="Fuente"><input name="fuente" className="input w-full" placeholder="Comercio, web, lista…" /></Campo>
            {interno && (
              <Campo etiqueta="Relevado por (opcional)">
                <select name="distribuidor_id" className="input w-full"><option value="">Equipo propio</option>{ds?.map((d) => <option key={d.id} value={d.id}>{d.razon_social}</option>)}</select>
              </Campo>
            )}
            <div><Enviar>Guardar precio</Enviar></div>
          </form>
        </Panel>

        <Panel titulo="¿No está en la lista? Agregá un producto de la competencia">
          <form action={crearProductoCompetencia} className="grid gap-3 sm:grid-cols-2">
            <Campo etiqueta="Competidor"><select name="competidor_id" className="input w-full"><option value="">—</option>{competidores?.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}</select></Campo>
            <Campo etiqueta="…o bodega nueva"><input name="competidor_nuevo" className="input w-full" placeholder="Nombre de la bodega / marca" /></Campo>
            <Campo etiqueta="Producto *"><input name="nombre" required className="input w-full" placeholder="Ej: Malbec Reserva 750 ml" /></Campo>
            <Campo etiqueta="Varietal"><input name="varietal" className="input w-full" /></Campo>
            <Campo etiqueta="Segmento"><input name="segmento" className="input w-full" placeholder="Premium, alta gama…" /></Campo>
            <Campo etiqueta={interno ? 'Compite con tu producto' : 'Compite con nuestro producto'}><select name="producto_ref_id" className="input w-full"><option value="">—</option>{productos?.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}</select></Campo>
            <div className="sm:col-span-2 mt-1 border-t border-border pt-3 text-xs font-medium text-muted-foreground">Precio relevado (opcional, se guarda junto con el producto)</div>
            <Campo etiqueta="Precio al público"><input name="precio" type="number" step="0.01" min={1} className="input w-full" /></Campo>
            <Campo etiqueta="Canal"><select name="canal" className="input w-full">{CANALES.map((c) => <option key={c} value={c}>{et(c)}</option>)}</select></Campo>
            <Campo etiqueta="Localidad"><input name="localidad" className="input w-full" /></Campo>
            <Campo etiqueta="Fuente"><input name="fuente" className="input w-full" placeholder="Comercio, web…" /></Campo>
            {interno && (
              <Campo etiqueta="Relevado por">
                <select name="distribuidor_id" className="input w-full"><option value="">Equipo propio</option>{ds?.map((d) => <option key={d.id} value={d.id}>{d.razon_social}</option>)}</select>
              </Campo>
            )}
            <div className="sm:col-span-2"><Enviar variante="secundario">Agregar</Enviar></div>
          </form>
        </Panel>

        <Panel titulo="Últimos relevamientos" className="xl:col-span-2">
          <TablaApilada>
            <thead><tr><th>Fecha</th><th>Producto</th><th>Canal</th><th>Tipo</th><th className="num">Precio</th><th>Lugar</th>{interno && <th>Relevado por</th>}</tr></thead>
            <tbody>
              {rel?.map((r) => (
                <tr key={r.id}>
                  <td>{fecha(r.fecha)}</td>
                  <td>{r.productos_competencia?.competidores?.nombre} — {r.productos_competencia?.nombre}</td>
                  <td>{et(r.canal)}</td>
                  <td className="text-xs">{r.tipo_precio}</td>
                  <td className="num">{pesos(r.precio)}</td>
                  <td className="text-xs">{r.localidad} {r.fuente && `· ${r.fuente}`}</td>
                  {interno && <td className="text-xs">{r.distribuidores?.razon_social ?? 'Equipo propio'}</td>}
                </tr>
              ))}
            </tbody>
          </TablaApilada>
          {!rel?.length && <Vacio>Sin relevamientos.</Vacio>}
        </Panel>
      </div>
    </>
  );
}
