import Link from 'next/link';
import { sesionBodega } from '@/lib/auth';
import { et, fecha, litros, numero } from '@/lib/format';
import { Aviso, Badge, BotonLink, Card, PageHeader, Stat, Vacio } from '@/components/ui';
import { Barras, LeyendaColores, VasijaTarjeta, colorVino, type VasijaMapa } from '@/components/bodega';

type V = VasijaMapa & { establecimiento_id: string; establecimiento: string; sector_id: string; sector: string; sector_orden: number; orden: number; activo: boolean };

export default async function MapaBodega({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; e?: string }> }) {
  const sp = await searchParams;
  const { supabase, operaBodega } = await sesionBodega();
  const [{ data: vs }, { data: lotes }, { data: pend }, { data: ultimos }] = await Promise.all([
    supabase.from('v_vasijas').select('*').eq('activo', true).order('establecimiento').order('sector_orden').order('sector').order('orden').order('codigo'),
    supabase.from('v_lotes').select('id,codigo,nombre,estado,color,regimen,propietario,litros').gt('litros', 0),
    supabase.from('movimientos_vino').select('id', { count: 'exact', head: false }).eq('estado', 'pendiente'),
    supabase.from('v_movimientos_vino').select('id,numero,tipo,estado,fecha_efecto,resumen,lotes,anulado_por_mov').order('numero', { ascending: false }).limit(8),
  ]);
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

  // agrupado por establecimiento y sector
  const grupos: { est: string; sectores: { sector: string; vasijas: V[] }[] }[] = [];
  for (const v of V_) {
    let g = grupos.find((x) => x.est === v.establecimiento);
    if (!g) grupos.push((g = { est: v.establecimiento, sectores: [] }));
    let s = g.sectores.find((x) => x.sector === v.sector);
    if (!s) g.sectores.push((s = { sector: v.sector, vasijas: [] }));
    s.vasijas.push(v);
  }

  const suma = <K extends string>(clave: (x: (typeof L)[number]) => K) => {
    const m = new Map<K, number>();
    for (const l of L) m.set(clave(l), (m.get(clave(l)) ?? 0) + Number(l.litros));
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  };
  const porEstado = suma((l) => l.estado as string);
  const porColor = suma((l) => (l.color ?? 'sin_color') as string);
  const porDueno = suma((l) => (l.propietario ?? 'Bodega') as string);
  const porSector = grupos.flatMap((g) =>
    g.sectores.map((s) => ({
      etiqueta: grupos.length > 1 ? `${g.est} · ${s.sector}` : s.sector,
      litros: s.vasijas.reduce((a, v) => a + Number(v.litros), 0),
      cap: s.vasijas.reduce((a, v) => a + Number(v.capacidad_l), 0),
    })),
  );

  return (
    <>
      <PageHeader
        titulo="Mapa de la bodega"
        sub="Cada vasija con su nivel de vino, en vivo. Tocá una para ver su contenido e historial."
        acciones={
          <>
            {operaBodega && <BotonLink href="/bodega/movimientos/nuevo">Registrar movimiento</BotonLink>}
            <BotonLink href="/bodega/tablero" variante="secundario">Tablero</BotonLink>
            <BotonLink href="/bodega/lotes" variante="secundario">Lotes</BotonLink>
          </>
        }
      />
      <Aviso sp={sp} />

      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Stat label="Vino en bodega" valor={litros(totalL)} detalle={`${L.length} lotes con vino`} href="/bodega/lotes" />
        <Stat label="Ocupación" valor={`${capacidad ? Math.round((totalL * 100) / capacidad) : 0}%`} detalle={`de ${litros(capacidad)}`} />
        <Stat label="Lugar libre" valor={litros(Math.max(0, capacidad - totalL))} />
        <Stat label="Vasijas vacías" valor={numero(vacias)} detalle={`de ${V_.length} activas`} href="/bodega/vasijas" />
        <Stat label="No operativas" valor={numero(noOperativas)} detalle="limpieza, reparación…" tono={noOperativas ? 'alerta' : 'neutro'} href="/bodega/vasijas" />
        <Stat label="Pendientes" valor={numero(pendientes)} detalle="movimientos por confirmar" tono={pendientes ? 'alerta' : 'ok'} href="/bodega/movimientos?estado=pendiente" />
      </div>

      {establecimientos.length > 1 && (
        <div className="mb-4 flex flex-wrap gap-2 text-sm">
          <Link href="/bodega" className={!filtro ? 'btn' : 'btn-sec'}>Todos</Link>
          {establecimientos.map(([id, n]) => (
            <Link key={id} href={`/bodega?e=${id}`} className={filtro === id ? 'btn' : 'btn-sec'}>{n}</Link>
          ))}
        </div>
      )}

      <Card titulo="Vasijas" acciones={<LeyendaColores />} className="mb-6">
        {!V_.length ? (
          <Vacio>
            Todavía no hay vasijas. Empezá por <Link href="/bodega/establecimientos" className="link">Establecimientos</Link> (establecimiento y sectores) y después
            cargá las <Link href="/bodega/vasijas" className="link">vasijas</Link>, o traé todo de una vez desde planillas en{' '}
            <Link href="/bodega/importar" className="link">Importar planillas</Link>.
          </Vacio>
        ) : (
          <div className="space-y-6">
            {grupos.map((g) => (
              <div key={g.est}>
                {grupos.length > 1 && <h3 className="mb-2 text-sm font-semibold text-tinta">{g.est}</h3>}
                <div className="space-y-4">
                  {g.sectores.map((s) => {
                    const l = s.vasijas.reduce((a, v) => a + Number(v.litros), 0);
                    const c = s.vasijas.reduce((a, v) => a + Number(v.capacidad_l), 0);
                    return (
                      <div key={s.sector}>
                        <div className="mb-2 flex items-baseline gap-2 text-xs text-neutral-500">
                          <span className="font-medium uppercase tracking-wide text-neutral-600">{s.sector}</span>
                          <span>{litros(l)} de {litros(c)}</span>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {s.vasijas.map((v) => <VasijaTarjeta key={v.id} v={v} />)}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      <div className="mb-6 grid gap-6 lg:grid-cols-3">
        <Card titulo="Vino por estado del lote">
          <Barras filas={porEstado.map(([k, v]) => ({ etiqueta: et(k), valor: v, href: `/bodega/lotes?estado=${k}` }))} />
        </Card>
        <Card titulo="Vino por color">
          <Barras filas={porColor.map(([k, v]) => ({ etiqueta: k === 'sin_color' ? 'Sin indicar' : et(k), valor: v, color: colorVino(k) }))} />
        </Card>
        <Card titulo="De quién es el vino">
          <Barras filas={porDueno.map(([k, v]) => ({ etiqueta: k, valor: v }))} />
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card titulo="Ocupación por sector">
          <Barras
            filas={porSector.map((s) => ({ etiqueta: s.etiqueta, valor: s.cap ? Math.round((s.litros * 100) / s.cap) : 0 }))}
            total={100}
            formato={(n) => `${n}%`}
          />
        </Card>
        <Card titulo="Últimos movimientos" acciones={<Link href="/bodega/movimientos" className="link text-xs">Ver todos</Link>}>
          {!ultimos?.length ? (
            <Vacio>Sin movimientos todavía.</Vacio>
          ) : (
            <ul className="divide-y divide-neutral-100 text-sm">
              {ultimos.map((m) => (
                <li key={m.id} className="flex items-center justify-between gap-3 py-2">
                  <div className="min-w-0">
                    <span className="font-medium">Nº {m.numero} · {et(m.tipo)}</span>
                    <div className="truncate text-xs text-neutral-500">{m.resumen}</div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2 text-xs text-neutral-500">
                    {fecha(m.fecha_efecto)}
                    <Badge estado={m.anulado_por_mov ? 'anulado' : m.estado}>{m.anulado_por_mov ? 'Anulado' : et(m.estado)}</Badge>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
