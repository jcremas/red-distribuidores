import Link from 'next/link';
import { redirect } from 'next/navigation';
import { fecha, hoy } from '@/lib/format';
import { Aviso } from '@/components/ui';
import { Encabezado, Vacio } from '@/components/svi/pagina';
import { TablaApilada } from '@/components/svi/tabla-apilada';
import { Insignia } from '@/components/svi/insignias';
import { CAMPO, Campo, ChipsEstado, Hoja, PieRegistrar } from '@/components/svi/hoja';
import { sesionCompras, cantidad } from '../comun';
import { guardarDatosCompraInsumo, solicitarNecesidades } from '../acciones';

// Necesidades de compra: stock mínimo + lo que van a consumir los embotellados planificados, con el plazo de reposición
// de cada insumo para pedir con anticipación (v_necesidades_compra, 0048).
type N = { insumo_id: string; codigo: string; nombre: string; unidad: string; stock: number; stock_minimo: number; en_camino: number; proxima_entrega: string | null;
  solicitado: number; necesidad_plan: number; primera_fecha_plan: string | null; embotellados: number; plazo_reposicion_dias: number; lote_compra: number | null;
  proveedor_habitual: string | null; proveedor_habitual_id: string | null; proyectado: number; faltante: number; sugerido: number; fecha_pedir: string; estado: string };

export default async function Necesidades({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; estado?: string; editar?: string }> }) {
  const sp = await searchParams;
  const { supabase, interno } = await sesionCompras();
  if (!interno) redirect('/compras/solicitudes');
  const [{ data }, { data: provs }] = await Promise.all([
    supabase.from('v_necesidades_compra').select('*').order('fecha_pedir'),
    sp.editar ? supabase.from('proveedores').select('id,razon_social').eq('activo', true).order('razon_social') : Promise.resolve({ data: [] }),
  ]);
  const todas = (data ?? []) as N[];
  const activo = sp.estado ?? (todas.some((n) => n.estado === 'pedir_ya') ? 'pedir_ya' : 'todas');
  const filas = activo === 'todas' ? todas : todas.filter((n) => n.estado === activo);
  const chips = [
    { id: 'pedir_ya', texto: 'Pedir ya', n: todas.filter((n) => n.estado === 'pedir_ya').length },
    { id: 'planificar', texto: 'Planificar', n: todas.filter((n) => n.estado === 'planificar').length },
    { id: 'ok', texto: 'Cubiertos', n: todas.filter((n) => n.estado === 'ok').length },
    { id: 'todas', texto: 'Todos', n: todas.length },
  ];
  const ed = sp.editar ? todas.find((n) => n.insumo_id === sp.editar) : null;
  const volver = `/compras/necesidades${activo !== 'pedir_ya' ? `?estado=${activo}` : ''}`;
  const en15 = new Date(Date.parse(`${hoy()}T12:00:00Z`) + 15 * 864e5).toISOString().slice(0, 10);
  return (
    <div className="font-svi">
      <Encabezado sobre="Administración · Compras" titulo="Necesidades de compra"
        bajada="Stock mínimo + lo que van a usar los embotellados planificados, menos lo que ya viene en órdenes de compra o está pedido. La fecha para pedir descuenta el plazo de reposición y los días de margen." />
      <Aviso sp={sp} />
      <ChipsEstado opciones={chips} activo={activo} href={(id) => `/compras/necesidades?estado=${id}`} />
      {!filas.length ? <Vacio titulo="Nada por acá" texto="Cargá el stock mínimo y el plazo de reposición de los insumos (botón Editar) y planificá los embotellados para ver qué hay que comprar y cuándo." /> : (
        <form action={solicitarNecesidades} className="space-y-4">
          <section className="card-soft overflow-x-auto">
            <TablaApilada alRas>
              <thead><tr><th className="w-8"></th><th>Insumo</th><th className="num">Stock</th><th className="num">Mínimo</th><th className="num">En camino</th><th className="num">Pedido</th><th className="num">Planificado</th><th className="num">Faltan</th><th>Pedir antes del</th><th className="num">Cantidad a pedir</th><th></th></tr></thead>
              <tbody>
                {filas.map((n) => (
                  <tr key={n.insumo_id}>
                    <td>{Number(n.faltante) > 0 && <input type="checkbox" name="sel" value={n.insumo_id} defaultChecked={n.estado === 'pedir_ya'} aria-label={`Pedir ${n.nombre}`} className="h-4 w-4 accent-[oklch(var(--primary))]" />}</td>
                    <td><span className="font-medium">{n.nombre}</span><span className="block text-xs text-muted-foreground">{n.codigo} · reposición {n.plazo_reposicion_dias} d{n.proveedor_habitual ? ` · ${n.proveedor_habitual}` : ''}</span></td>
                    <td className={`num ${Number(n.stock) < Number(n.stock_minimo) ? 'font-semibold text-destructive' : ''}`}>{cantidad(n.stock)} {n.unidad}</td>
                    <td className="num text-muted-foreground">{cantidad(n.stock_minimo)}</td>
                    <td className="num">{Number(n.en_camino) ? <>{cantidad(n.en_camino)}<span className="block text-xs text-muted-foreground">{fecha(n.proxima_entrega)}</span></> : '—'}</td>
                    <td className="num">{Number(n.solicitado) ? cantidad(n.solicitado) : '—'}</td>
                    <td className="num">{Number(n.necesidad_plan) ? <>{cantidad(n.necesidad_plan)}<span className="block text-xs text-muted-foreground">{n.embotellados} emb. · {fecha(n.primera_fecha_plan)}</span></> : '—'}</td>
                    <td className="num font-semibold">{Number(n.faltante) ? cantidad(n.faltante) : '—'}</td>
                    <td>{n.estado === 'ok' ? <Insignia tono="ok">Cubierto</Insignia> : n.estado === 'pedir_ya' ? <Insignia tono="peligro" punto>Ya ({fecha(n.fecha_pedir)})</Insignia> : <Insignia tono="alerta">{fecha(n.fecha_pedir)}</Insignia>}</td>
                    <td className="num">{Number(n.faltante) > 0 && <input name={`cant_${n.insumo_id}`} defaultValue={n.sugerido} inputMode="decimal" className="h-9 w-24 rounded-lg border border-border bg-card px-2 text-right" aria-label={`Cantidad de ${n.nombre}`} />}</td>
                    <td><Link href={`/compras/necesidades?estado=${activo}&editar=${n.insumo_id}`} scroll={false} className="text-xs font-medium text-primary hover:underline">Editar</Link></td>
                  </tr>
                ))}
              </tbody>
            </TablaApilada>
          </section>
          {filas.some((n) => Number(n.faltante) > 0) && (
            <div className="card-soft flex flex-wrap items-end gap-3 p-4">
              <Campo etiqueta="Se necesita para el"><input type="date" name="fecha_necesidad" required min={hoy()} defaultValue={en15} className={CAMPO} /></Campo>
              <Campo etiqueta="Para"><select name="ambito" className={CAMPO}><option value="red">Red y fraccionamiento</option><option value="bodega">Bodega</option></select></Campo>
              <button className="h-11 rounded-lg bg-primary px-5 text-sm font-medium text-primary-foreground hover:bg-primary/90">Crear solicitud con lo tildado</button>
            </div>
          )}
        </form>
      )}
      {ed && (
        <Hoja cerrar={volver} sobre="Datos de compra" titulo={ed.nombre} bajada="Con esto se calcula cuándo pedir y cuánto." pie={<PieRegistrar cerrar={volver} form="form-ins" />}>
          <form id="form-ins" action={guardarDatosCompraInsumo} className="space-y-4">
            <input type="hidden" name="id" value={ed.insumo_id} /><input type="hidden" name="volver" value={volver} />
            <div className="grid grid-cols-2 gap-3">
              <Campo etiqueta="Stock mínimo" unidad={ed.unidad}><input name="stock_minimo" defaultValue={ed.stock_minimo} inputMode="decimal" className={`${CAMPO} pr-12`} /></Campo>
              <Campo etiqueta="Plazo de reposición" unidad="días"><input name="plazo_reposicion_dias" defaultValue={ed.plazo_reposicion_dias} inputMode="numeric" className={`${CAMPO} pr-14`} /></Campo>
              <Campo etiqueta="Se compra de a" unidad={ed.unidad} ayuda="Múltiplo de compra (caja, pallet). Vacío = cualquier cantidad."><input name="lote_compra" defaultValue={ed.lote_compra ?? ''} inputMode="decimal" className={`${CAMPO} pr-12`} /></Campo>
            </div>
            <Campo etiqueta="Proveedor habitual"><select name="proveedor_habitual_id" defaultValue={ed.proveedor_habitual_id ?? ''} className={CAMPO}><option value="">—</option>{(provs ?? []).map((p: { id: string; razon_social: string }) => <option key={p.id} value={p.id}>{p.razon_social}</option>)}</select></Campo>
          </form>
        </Hoja>
      )}
    </div>
  );
}
