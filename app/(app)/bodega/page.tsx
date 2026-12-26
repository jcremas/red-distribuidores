import Link from 'next/link';
import { traerTodo } from '@/lib/traer-todo';
import { sesionBodega } from '@/lib/auth';
import { et, fecha, litros, numero } from '@/lib/format';
import { Plus } from 'lucide-react';
import { Aviso, Vacio } from '@/components/ui';
import { Barras, colorVino, type VasijaMapa } from '@/components/bodega';
import { BOTON, Encabezado, Vacio as VacioSvi, Panel } from '@/components/svi/pagina';
import { Chip } from '@/components/svi/lista';
import { LeyendaVino, MapaEstablecimientos, pctOcupado } from '@/components/svi/mapa-nave';
import { agruparMapa, type VasijaMapaFila } from '@/lib/mapa-vasijas';
import { Kpi } from '@/components/svi/kpi';
import { tonoEstado } from '@/components/svi/tonos';
import { Insignia } from '@/components/svi/insignias';

type V = VasijaMapa & VasijaMapaFila & { sector_orden: number; orden: number; activo: boolean };


export default async function MapaBodega({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; e?: string }> }) {
  const sp = await searchParams;
  const { supabase, operaBodega } = await sesionBodega();
  const [{ data: vs }, { data: lotes }, { data: pend }, { data: ultimos }, { data: ests }] = await Promise.all([
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    traerTodo<any>(() => supabase.from('v_vasijas').select('*').eq('activo', true).order('establecimiento').order('sector_orden').order('sector').order('orden').order('codigo').order('id')).then((data) => ({ data })),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    traerTodo<any>(() => supabase.from('v_lotes').select('id,codigo,nombre,estado,color,regimen,propietario,litros').gt('litros', 0).order('id')).then((data) => ({ data })),
    supabase.from('movimientos_vino').select('id', { count: 'exact', head: false }).eq('estado', 'pendiente'),
    supabase.from('v_movimientos_vino').select('id,numero,tipo,estado,fecha_efecto,resumen,lotes,anulado_por_mov').order('numero', { ascending: false }).limit(8),
    supabase.from('establecimientos').select('id,localidad'),
  ]);
  const localidad = new Map((ests ?? []).map((e) => [e.id as string, e.localidad as string | null]));
  const todas = (vs ?? []) as V[];
  const establecimientos = [...new Map(todas.map((v) => [v.establecimiento_id, v.establecimiento])).entries()];
  const filtro = sp.e && establecimientos.some(([id]) => id === sp.e) ? sp.e : null;
  const V_ = filtro ? todas.filter((v) => v.establecimiento_id === filtro) : todas;

  const L = lotes ?? [];
  const totalL = V_.reduce((s, v) => s + Number(v.litros), 0);
  const capacidad = V_.reduce((s, v) => s + Number(v.capacidad_l), 0);
  const vacias = V_.filter((v) => Number(v.litros) === 0 && v.estado === 'operativa').length;
  const noOperativas = V_.filter((v) => v.estado !== 'operativa').length;
  const pendientes = pend?.length ?? 0;

  // agrupado por ID de establecimiento y de nave (lib/mapa-vasijas): dos naves pueden llamarse igual
  const mapa = agruparMapa(V_);
  const suma = <K extends string>(clave: (x: (typeof L)[number]) => K) => {
    const m = new Map<K, number>();
    for (const l of L) m.set(clave(l), (m.get(clave(l)) ?? 0) + Number(l.litros));
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  };
  const porEstado = suma((l) => l.estado as string);
  const porColor = suma((l) => (l.color ?? 'sin_color') as string);
  const porDueno = suma((l) => (l.propietario ?? 'Bodega') as string);
  const porSector = mapa.flatMap((g) =>
    g.naves.map((s) => ({ etiqueta: mapa.length > 1 ? `${g.nombre} · ${s.nombre}` : s.nombre, litros: s.litros, cap: s.capacidad })),
  );

  return (
    <div className="font-svi">
      <Encabezado sobre="Bodega · Mapa" titulo="Mapa de vasijas"
        bajada={V_.length ? `${litros(totalL)} en ${numero(V_.length)} ${V_.length === 1 ? 'vasija' : 'vasijas'} · ${pctOcupado(totalL, capacidad)}` : 'Cada vasija con su nivel de vino. Tocá una para ver su contenido e historial.'}
        acciones={<>
          <Link href="/bodega/tablero" className={BOTON.borde}>Tablero</Link>
          <Link href="/bodega/lotes" className={BOTON.borde}>Lotes</Link>
          {operaBodega && <Link href="/bodega/movimientos/nuevo" className={BOTON.primario}><Plus className="h-4 w-4" aria-hidden /> Registrar movimiento</Link>}
        </>} />
      <Aviso sp={sp} />

      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Kpi etiqueta="Vino en bodega" valor={litros(totalL)} detalle={`${L.length} lotes con vino`} href="/bodega/lotes" />
        <Kpi etiqueta="Ocupación" valor={`${capacidad ? Math.round((totalL * 100) / capacidad) : 0}%`} detalle={`de ${litros(capacidad)}`} />
        <Kpi etiqueta="Lugar libre" valor={litros(Math.max(0, capacidad - totalL))} />
        <Kpi etiqueta="Vasijas vacías" valor={numero(vacias)} detalle={`de ${V_.length} activas`} href="/bodega/vasijas" />
        <Kpi etiqueta="No operativas" valor={numero(noOperativas)} detalle="limpieza, reparación…" tono={noOperativas ? 'peligro' : 'neutro'} href="/bodega/vasijas" />
        <Kpi etiqueta="Pendientes" valor={numero(pendientes)} detalle="movimientos por confirmar" tono={pendientes ? 'peligro' : 'ok'} href="/bodega/movimientos?estado=pendiente" />
      </div>

      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        {establecimientos.length > 1 ? (
          <div className="flex flex-wrap gap-1.5">
            <Chip href="/bodega" activo={!filtro}>Todos</Chip>
            {establecimientos.map(([id, n]) => <Chip key={id} href={`/bodega?e=${id}`} activo={filtro === id}>{n}</Chip>)}
          </div>
        ) : <span />}
        <LeyendaVino borde={false} />
      </div>

      {!V_.length ? (
        <VacioSvi titulo="Todavía no hay vasijas"
          texto={<>Empezá por <Link href="/bodega/establecimientos" className="font-medium text-primary hover:underline">Establecimientos</Link> (establecimiento y naves) y después cargá las <Link href="/bodega/vasijas" className="font-medium text-primary hover:underline">vasijas</Link>, o traé todo de una vez desde <Link href="/bodega/importar" className="font-medium text-primary hover:underline">Importar planillas</Link>.</>} />
      ) : (
        <MapaEstablecimientos mapa={mapa} localidad={localidad} />
      )}

      <div className="mb-6 grid gap-6 lg:grid-cols-3">
        <Panel titulo="Vino por estado del lote">
          <Barras filas={porEstado.map(([k, v]) => ({ etiqueta: et(k), valor: v, href: `/bodega/lotes?estado=${k}` }))} />
        </Panel>
        <Panel titulo="Vino por color">
          <Barras filas={porColor.map(([k, v]) => ({ etiqueta: k === 'sin_color' ? 'Sin indicar' : et(k), valor: v, color: colorVino(k) }))} />
        </Panel>
        <Panel titulo="De quién es el vino">
          <Barras filas={porDueno.map(([k, v]) => ({ etiqueta: k, valor: v }))} />
        </Panel>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel titulo="Ocupación por sector">
          <Barras
            filas={porSector.map((s) => ({ etiqueta: s.etiqueta, valor: s.cap ? Math.round((s.litros * 100) / s.cap) : 0 }))}
            total={100}
            formato={(n) => `${n}%`}
          />
        </Panel>
        <Panel titulo="Últimos movimientos" accion={<Link href="/bodega/movimientos" className="link text-xs">Ver todos</Link>}>
          {!ultimos?.length ? (
            <Vacio>Sin movimientos todavía.</Vacio>
          ) : (
            <ul className="divide-y divide-border text-sm">
              {ultimos.map((m) => (
                <li key={m.id} className="flex items-center justify-between gap-3 py-2">
                  <div className="min-w-0">
                    <span className="font-medium">Nº {m.numero} · {et(m.tipo)}</span>
                    <div className="truncate text-xs text-muted-foreground">{m.resumen}</div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
                    {fecha(m.fecha_efecto)}
                    <Insignia tono={tonoEstado(m.anulado_por_mov ? 'anulado' : m.estado)}>{m.anulado_por_mov ? 'Anulado' : et(m.estado)}</Insignia>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </div>
  );
}
