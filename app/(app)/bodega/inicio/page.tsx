import Link from 'next/link';
import { traerTodo } from '@/lib/traer-todo';
import { ClipboardList, Flame, TriangleAlert, Wine } from 'lucide-react';
import { sesionBodega } from '@/lib/auth';
import { hoy, nf } from '@/lib/format';
import { alarmasBodega } from '@/lib/alarmas-bodega';
import { Aviso } from '@/components/ui';
import { Kpi, type Variacion } from '@/components/svi/kpi';
import { AlarmaTarjeta } from '@/components/svi/alarma';
import { FichaVasija, LeyendaVino, type VasijaFicha } from '@/components/svi/mapa-nave';
import { Aparecer, BOTON, Encabezado, Panel, Vacio } from '@/components/svi/pagina';

// Inicio 3.0 de la bodega (skill ux-ui-svi): primero lo que hay que resolver hoy, después cómo está todo.

type V = VasijaFicha & { sector_id: string; sector: string; sector_orden: number; establecimiento: string; orden: number };
const TZ = 'America/Argentina/Buenos_Aires';
const num = (n: number, d = 0) => nf(n, { minimumFractionDigits: d, maximumFractionDigits: d });
const VOLVER = '/bodega/inicio';

function saludo() {
  const h = Number(new Intl.DateTimeFormat('es-AR', { hour: 'numeric', hourCycle: 'h23', timeZone: TZ }).format(new Date()));
  return h < 13 ? 'Buen día' : h < 20 ? 'Buenas tardes' : 'Buenas noches';
}
function fechaLarga() {
  const d = new Date();
  const dia = new Intl.DateTimeFormat('es-AR', { weekday: 'long', timeZone: TZ }).format(d);
  const f = new Intl.DateTimeFormat('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: TZ }).format(d);
  return `${dia} ${f}`;
}
const restarDias = (iso: string, n: number) => new Date(Date.parse(`${iso}T12:00:00Z`) - n * 86400000).toISOString().slice(0, 10);

export default async function InicioBodega({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; s?: string }> }) {
  const sp = await searchParams;
  const { supabase, perfil, enologo } = await sesionBodega();
  const h = hoy();

  const [{ data: vs }, { data: flujo }, { alarmas, F, frenadas, R, O, vencidas }] = await Promise.all([
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    traerTodo<any>(() => supabase.from('v_vasijas').select('id,codigo,tipo,lotes,capacidad_l,litros,ocupacion_pct,estado,lote_codigo,lote_color,sector_id,sector,sector_orden,establecimiento,orden').eq('activo', true)
      .order('establecimiento').order('sector_orden').order('orden').order('codigo').order('id')).then((data) => ({ data })),
    supabase.rpc('flujo_vino', { p_desde: restarDias(h, 30), p_hasta: h }),
    alarmasBodega(supabase),
  ]);

  // Vino en bodega y su variación en 30 días (flujo_vino: existencia inicial y final)
  const V_ = (vs ?? []) as V[];
  const total = V_.reduce((s, v) => s + Number(v.litros), 0);
  const capacidad = V_.reduce((s, v) => s + Number(v.capacidad_l), 0);
  const fl = (flujo ?? []) as { origen: string; destino: string; litros: number }[];
  const inicial = fl.filter((f) => f.origen === 'inicial').reduce((s, f) => s + Number(f.litros), 0);
  const final = fl.filter((f) => f.destino === 'final').reduce((s, f) => s + Number(f.litros), 0);
  const variacionVino: Variacion | undefined = inicial > 0
    ? { texto: `${final >= inicial ? '+' : '−'}${num(Math.abs(((final - inicial) * 100) / inicial), 1)} %`, sube: final >= inicial, sentido: 'neutra' }
    : undefined;
  const lotesAlerta = new Set([...R.map((r) => r.lote_id), ...frenadas.keys()]);
  const mostradas = alarmas.slice(0, 6);

  // Mapa de una nave: la elegida o la que tiene más vino
  const sectores = [...new Map(V_.map((v) => [v.sector_id, { id: v.sector_id, nombre: v.sector, est: v.establecimiento }])).values()];
  const litrosSector = (id: string) => V_.filter((v) => v.sector_id === id).reduce((s, v) => s + Number(v.litros), 0);
  const elegido = sectores.find((s) => s.id === sp.s) ?? [...sectores].sort((a, b) => litrosSector(b.id) - litrosSector(a.id))[0];
  const naveV = elegido ? V_.filter((v) => v.sector_id === elegido.id) : [];
  const libres = naveV.filter((v) => Number(v.litros) <= 0 && v.estado === 'operativa').length;

  const nombre = perfil.nombre?.split(' ')[0] ?? '';
  return (
    <div className="font-svi text-foreground">
      <div className="mx-auto max-w-7xl">
        <Encabezado
          sobre={fechaLarga()}
          titulo={`${saludo()}${nombre ? `, ${nombre}` : ''}`}
          bajada={alarmas.length ? `Tenés ${alarmas.length} ${alarmas.length === 1 ? 'tema' : 'temas'} para resolver hoy.` : 'No hay nada urgente para resolver hoy.'}
          acciones={<Link href="/alarmas" className={BOTON.borde}>Centro de alarmas</Link>}
        />
        <Aviso sp={sp} />

        <div className="mb-8 grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
          <Kpi orden={0} etiqueta="Vino en bodega" icono={Wine} valor={num(total)} unidad="L" href="/bodega"
            detalle={`Ocupación ${capacidad ? Math.round((total * 100) / capacidad) : 0} %`} variacion={variacionVino} />
          <Kpi orden={1} etiqueta="Lotes con alerta" icono={TriangleAlert} valor={num(lotesAlerta.size)} href="/bodega/recomendaciones"
            tono={lotesAlerta.size ? 'peligro' : 'neutro'} detalle={lotesAlerta.size ? 'Necesitan una decisión' : 'Ningún lote con alertas sin orden'} />
          <Kpi orden={2} etiqueta="En fermentación" icono={Flame} valor={num(F.length)} unidad={F.length === 1 ? 'lote' : 'lotes'} href="/bodega/fermentaciones"
            detalle={frenadas.size ? `${frenadas.size} ${frenadas.size === 1 ? 'frenada' : 'frenadas'}` : F.length ? 'Todas avanzan' : 'Ninguna en curso'}
            tonoDetalle={frenadas.size ? 'peligro' : F.length ? 'ok' : undefined} />
          <Kpi orden={3} etiqueta="Órdenes de hoy" icono={ClipboardList} valor={num(O.length)} href="/bodega/ordenes"
            detalle={vencidas.length ? `${vencidas.length} ${vencidas.length === 1 ? 'vencida' : 'vencidas'}` : 'Ninguna vencida'}
            tonoDetalle={vencidas.length ? 'alerta' : undefined} />
        </div>

        <div className="grid gap-6 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
          <section>
            <div className="mb-3 flex items-baseline justify-between gap-3">
              <h2 className="font-display text-[1.75rem] font-semibold tracking-[-0.01em]">Para resolver hoy</h2>
              <Link href="/alarmas" className="text-xs font-medium text-primary hover:underline">Ver todas las alarmas</Link>
            </div>
            {!mostradas.length ? (
              <Vacio titulo="Todo en orden" texto="No hay fermentaciones frenadas, recomendaciones sin orden, órdenes vencidas ni movimientos trabados." />
            ) : (
              <div className="space-y-3">
                {mostradas.map((a, i) => (
                  <Aparecer key={a.id} orden={i + 4}><AlarmaTarjeta alarma={a} puedeActuar={enologo} volver={VOLVER} /></Aparecer>
                ))}
                {alarmas.length > mostradas.length && (
                  <p className="text-sm text-muted-foreground">Y {alarmas.length - mostradas.length} más en <Link href="/bodega/recomendaciones" className="font-medium text-primary hover:underline">Recomendaciones</Link>, <Link href="/bodega/fermentaciones" className="font-medium text-primary hover:underline">Fermentaciones</Link> y <Link href="/bodega/ordenes" className="font-medium text-primary hover:underline">Órdenes</Link>.</p>
                )}
              </div>
            )}
          </section>

          <Aparecer orden={5}>
            <Panel
              titulo={elegido ? `${elegido.nombre}${sectores.length > 1 && new Set(sectores.map((s) => s.est)).size > 1 ? ` · ${elegido.est}` : ''}` : 'Vasijas'}
              bajada={elegido ? `${num(litrosSector(elegido.id))} L · ${libres} ${libres === 1 ? 'vasija libre' : 'vasijas libres'}` : undefined}
              accion={<Link href="/bodega" className={BOTON.borde}>Ver mapa completo</Link>}
            >
              {sectores.length > 1 && (
                <div className="mb-3 flex flex-wrap gap-1.5">
                  {sectores.slice(0, 8).map((s) => (
                    <Link key={s.id} href={`/bodega/inicio?s=${s.id}`}
                      className={`rounded-full border px-2.5 py-0.5 text-xs ${s.id === elegido?.id ? 'border-primary/30 bg-primary/10 font-medium text-primary' : 'border-border text-muted-foreground hover:bg-accent'}`}>
                      {s.nombre}
                    </Link>
                  ))}
                </div>
              )}
              {!naveV.length ? (
                <Vacio titulo="Sin vasijas" texto={<>Cargalas en <Link href="/bodega/vasijas" className="font-medium text-primary hover:underline">Vasijas</Link>.</>} />
              ) : (
                <>
                  <div className="mb-4 grid grid-cols-3 gap-2.5 sm:grid-cols-4">
                    {naveV.slice(0, 24).map((v, i) => <FichaVasija key={v.id} v={v} orden={i} />)}
                  </div>
                  {naveV.length > 24 && <p className="mb-3 text-xs text-muted-foreground">Y {naveV.length - 24} vasijas más en el mapa completo.</p>}
                  <LeyendaVino />
                </>
              )}
            </Panel>
          </Aparecer>
        </div>
      </div>
    </div>
  );
}
