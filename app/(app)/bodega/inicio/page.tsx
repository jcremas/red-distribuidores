import Link from 'next/link';
import { ClipboardList, Flame, TriangleAlert, Wine } from 'lucide-react';
import { sesionBodega } from '@/lib/auth';
import { et, hoy } from '@/lib/format';
import { Aviso } from '@/components/ui';
import { Kpi, type Variacion } from '@/components/svi/kpi';
import { AlarmaTarjeta, type Alarma } from '@/components/svi/alarma';
import { FichaVasija, LeyendaVino, type VasijaFicha } from '@/components/svi/mapa-nave';
import { Aparecer, BOTON, Encabezado, Panel, Vacio } from '@/components/svi/pagina';
import type { Prioridad } from '@/components/svi/insignias';
import type { Recomendacion } from '../recomendaciones/lista';

// Inicio 3.0 de la bodega (skill ux-ui-svi): primero lo que hay que resolver hoy, después cómo está todo.

type V = VasijaFicha & { sector_id: string; sector: string; sector_orden: number; establecimiento: string; orden: number };
type Ctrl = { lote_id: string; fecha: string; densidad: number | null };
const TZ = 'America/Argentina/Buenos_Aires';
const num = (n: number, d = 0) => n.toLocaleString('es-AR', { minimumFractionDigits: d, maximumFractionDigits: d });
const PRIO: Record<string, Prioridad> = { alta: 'Alta', normal: 'Media', baja: 'Baja' };
const ORDEN_PRIO: Record<Prioridad, number> = { Alta: 0, Media: 1, Baja: 2 };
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
  const hace48 = new Date(Date.now() - 48 * 3600000).toISOString();

  const [{ data: vs }, { data: recs }, { data: ferm }, { data: ords }, { data: pend }, { data: flujo }] = await Promise.all([
    supabase.from('v_vasijas').select('id,codigo,capacidad_l,litros,ocupacion_pct,estado,lote_codigo,lote_color,sector_id,sector,sector_orden,establecimiento,orden').eq('activo', true)
      .order('establecimiento').order('sector_orden').order('orden').order('codigo'),
    supabase.from('v_recomendaciones').select('*').eq('vigente', true).is('orden_id', null).limit(500),
    supabase.from('v_fermentaciones').select('lote_id,codigo,nombre,color,ultimo_control,densidad,temperatura,vasijas_codigos'),
    supabase.from('v_ordenes_trabajo').select('id,numero,titulo,prioridad,fecha_programada,vencida,asignado_nombre,lote_codigo').in('estado', ['pendiente', 'en_curso'])
      .lte('fecha_programada', h).order('fecha_programada').limit(200),
    supabase.from('movimientos_vino').select('id,numero,tipo,created_at').eq('estado', 'pendiente').lt('created_at', hace48).order('created_at').limit(50),
    supabase.rpc('flujo_vino', { p_desde: restarDias(h, 30), p_hasta: h }),
  ]);

  const F = ferm ?? [];
  const ids = F.map((f) => f.lote_id);
  const { data: ctrl } = ids.length
    ? await supabase.from('controles_fermentacion').select('lote_id,fecha,densidad').in('lote_id', ids).not('densidad', 'is', null)
        .gte('fecha', new Date(Date.now() - 72 * 3600000).toISOString()).order('fecha').limit(5000)
    : { data: [] as Ctrl[] };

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

  // Fermentaciones: frenada = la densidad no bajó en ~24 h; sin control en 24 h
  const C = (ctrl ?? []) as Ctrl[];
  const frenadas = new Map<string, { antes: number; ahora: number }>();
  for (const f of F) {
    const cs = C.filter((c) => c.lote_id === f.lote_id);
    const ult = cs.at(-1);
    if (!ult || ult.densidad == null || Number(ult.densidad) < 1.0) continue;
    const t = Date.parse(ult.fecha);
    const previo = [...cs].reverse().find((c) => t - Date.parse(c.fecha) >= 18 * 3600000);
    if (previo && Number(previo.densidad) - Number(ult.densidad) < 0.002) frenadas.set(f.lote_id, { antes: Number(previo.densidad), ahora: Number(ult.densidad) });
  }
  const sinControl = F.filter((f) => !frenadas.has(f.lote_id) && (!f.ultimo_control || Date.now() - Date.parse(f.ultimo_control) > 24 * 3600000));

  const R = (recs ?? []) as Recomendacion[];
  const O = ords ?? [];
  const vencidas = O.filter((o) => o.vencida);
  const P = pend ?? [];
  const lotesAlerta = new Set([...R.map((r) => r.lote_id), ...frenadas.keys()]);
  const dens = (n: number) => num(n, 3);

  // Para resolver hoy
  const alarmas: Alarma[] = [
    ...F.filter((f) => frenadas.has(f.lote_id)).map((f): Alarma => {
      const d = frenadas.get(f.lote_id)!;
      return {
        id: `frenada:${f.lote_id}`, prioridad: 'Alta', area: 'Fermentación',
        titulo: `${f.codigo}${f.nombre ? ` ${f.nombre}` : ''}: fermentación frenada`,
        porque: `La densidad no bajó en las últimas 24 h (${dens(d.antes)} → ${dens(d.ahora)})${f.temperatura != null ? ` y la temperatura está en ${num(Number(f.temperatura), 1)} °C` : ''}. Si no se reactiva, puede quedar azúcar residual y subir la volátil.`,
        enlaces: [
          { href: '/bodega/ordenes?nueva=1', texto: 'Crear orden de trabajo', icono: 'nueva', principal: true },
          { href: `/bodega/lotes/${f.lote_id}`, texto: 'Ver curva', icono: 'curva' },
          { href: '/bodega/fermentaciones', texto: 'Cargar control', icono: 'control' },
        ],
      };
    }),
    ...R.map((r): Alarma => ({
      id: `rec:${r.lote_id}:${r.regla_id}`, prioridad: PRIO[r.prioridad] ?? 'Media', area: 'Calidad',
      titulo: `${r.lote_codigo}${r.lote_nombre ? ` ${r.lote_nombre}` : ''}: ${r.nombre}`,
      porque: r.recomendacion,
      recomendacion: { lote_id: r.lote_id, regla_id: r.regla_id },
      enlaces: [{ href: `/bodega/lotes/${r.lote_id}#recomendaciones`, texto: 'Ver lote', icono: 'curva' }],
    })),
    ...sinControl.map((f): Alarma => ({
      id: `sinctrl:${f.lote_id}`, prioridad: 'Media', area: 'Fermentación',
      titulo: `${f.codigo}: sin control de fermentación en 24 h`,
      porque: f.ultimo_control ? `El último control es de hace ${Math.round((Date.now() - Date.parse(f.ultimo_control)) / 3600000)} h. Sin medir no se ve si se frena o se recalienta.` : 'Todavía no tiene ninguna medición de densidad ni temperatura.',
      enlaces: [{ href: '/bodega/fermentaciones', texto: 'Cargar control', icono: 'control', principal: true }],
    })),
    ...vencidas.map((o): Alarma => ({
      id: `orden:${o.id}`, prioridad: o.prioridad === 'alta' ? 'Alta' : 'Media', area: 'Órdenes', responsable: o.asignado_nombre,
      titulo: `Orden Nº ${o.numero} vencida: ${o.titulo}`,
      porque: `Estaba para el ${o.fecha_programada.split('-').reverse().join('/')}${o.lote_codigo ? ` (lote ${o.lote_codigo})` : ''} y sigue abierta.`,
      enlaces: [{ href: '/bodega/ordenes', texto: 'Ver orden', icono: 'orden' }],
    })),
    ...P.map((m): Alarma => ({
      id: `pend:${m.id}`, prioridad: 'Media', area: 'Movimientos',
      titulo: `Movimiento Nº ${m.numero} (${et(m.tipo)}) pendiente hace más de 48 h`,
      porque: 'Mientras no se confirme, reserva vino y el saldo de las vasijas no lo refleja.',
      enlaces: [{ href: '/bodega/movimientos?estado=pendiente', texto: 'Revisar', icono: 'ver' }],
    })),
  ].sort((a, b) => ORDEN_PRIO[a.prioridad] - ORDEN_PRIO[b.prioridad]);
  const mostradas = alarmas.slice(0, 6);

  // Mapa de una nave: la elegida o la que tiene más vino
  const sectores = [...new Map(V_.map((v) => [v.sector_id, { id: v.sector_id, nombre: v.sector, est: v.establecimiento }])).values()];
  const litrosSector = (id: string) => V_.filter((v) => v.sector_id === id).reduce((s, v) => s + Number(v.litros), 0);
  const elegido = sectores.find((s) => s.id === sp.s) ?? [...sectores].sort((a, b) => litrosSector(b.id) - litrosSector(a.id))[0];
  const naveV = elegido ? V_.filter((v) => v.sector_id === elegido.id) : [];
  const libres = naveV.filter((v) => Number(v.litros) <= 0 && v.estado === 'operativa').length;

  const nombre = perfil.nombre?.split(' ')[0] ?? '';
  return (
    <div className="-m-4 min-h-screen bg-background p-4 font-svi text-foreground sm:-m-6 sm:p-6 lg:-m-8 lg:p-10">
      <div className="mx-auto max-w-7xl">
        <Encabezado
          sobre={fechaLarga()}
          titulo={`${saludo()}${nombre ? `, ${nombre}` : ''}`}
          bajada={alarmas.length ? `Tenés ${alarmas.length} ${alarmas.length === 1 ? 'tema' : 'temas'} para resolver hoy.` : 'No hay nada urgente para resolver hoy.'}
          acciones={<Link href="/bodega/movimientos/nuevo" className={BOTON.primario}>+ Registrar</Link>}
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
              <Link href="/bodega/recomendaciones" className="text-xs font-medium text-primary hover:underline">Ver todas las recomendaciones</Link>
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
                    {naveV.slice(0, 24).map((v) => <FichaVasija key={v.id} v={v} />)}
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
