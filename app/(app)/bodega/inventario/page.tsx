import Link from 'next/link';
import { Paginador } from '@/components/svi/lista';
import { POR_PAGINA, numeroPagina, rangoPagina } from '@/lib/paginacion';
import { Plus, QrCode } from 'lucide-react';
import { sesionBodega } from '@/lib/auth';
import { et, fecha, hoy, litros, numero } from '@/lib/format';
import { Aviso } from '@/components/ui';
import { BOTON, Encabezado, Vacio } from '@/components/svi/pagina';
import { Insignia } from '@/components/svi/insignias';
import { tonoEstado } from '@/components/svi/tonos';
import { CAMPO, Campo, Hoja, PieRegistrar } from '@/components/svi/hoja';
import { FilaTarjeta, ListaAdaptable } from '@/components/svi/lista';
import { abrirInventario } from '../acciones';

// Inventario físico (estilo Administración): los abiertos arriba con su avance, la lista en tabla (PC)
// o tarjetas (celular) y «Abrir un inventario» en panel (?nuevo=1). La medición sigue en /bodega/inventario/[id].
type I = {
  id: string; numero: number; fecha: string; estado: string; establecimiento: string | null; sector: string | null; medidas: number; vasijas: number;
  litros_sistema: number; litros_medidos: number | null; diferencia: number | null; ajuste_numero: number | null; creado_por_nombre: string | null;
};
const alcance = (i: I) => (i.sector ? `${i.establecimiento} · ${i.sector}` : i.establecimiento ?? 'Toda la bodega');
const pct = (i: I) => Math.round((Number(i.medidas) * 100) / Math.max(1, Number(i.vasijas)));
const difTexto = (d: number) => `${d > 0 ? '+' : ''}${litros(d)}`;

export default async function Inventarios({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; nuevo?: string; pagina?: string }> }) {
  const sp = await searchParams;
  const { supabase, enologo } = await sesionBodega();
  const pagina = numeroPagina(sp.pagina);
  const [{ data: invs, count }, { data: abiertosData }, { data: ests }, { data: secs }] = await Promise.all([
    supabase.from('v_inventarios_vino').select('*', { count: 'exact' }).order('numero', { ascending: false }).order('id').range(...rangoPagina(pagina)),
    supabase.from('v_inventarios_vino').select('*').eq('estado', 'abierto').order('numero', { ascending: false }),
    supabase.from('establecimientos').select('id,nombre').eq('activo', true).order('nombre'),
    supabase.from('sectores').select('id,nombre,establecimiento_id').eq('activo', true).order('orden'),
  ]);
  const todos = (invs ?? []) as I[];
  const abiertos = (abiertosData ?? []) as I[];

  return (
    <div className="font-svi">
      <Encabezado sobre="Bodega · Instalaciones" titulo="Inventario físico"
        bajada="Recuento de las vasijas: se mide cada una (varilla, caudalímetro…) y al cerrar, las diferencias con el sistema entran como un ajuste."
        acciones={<>
          <Link href="/bodega/vasijas/etiquetas" className={BOTON.borde}><QrCode className="h-4 w-4" aria-hidden /> Etiquetas QR</Link>
          {enologo && <Link href="/bodega/inventario?nuevo=1" scroll={false} className={BOTON.primario}><Plus className="h-4 w-4" aria-hidden /> Abrir un inventario</Link>}
        </>} />
      <Aviso sp={sp} />

      {abiertos.length > 0 && (
        <div className="mb-6 grid gap-3 md:grid-cols-2">
          {abiertos.map((i) => (
            <Link key={i.id} href={`/bodega/inventario/${i.id}`} className="card-soft block border-l-4 border-l-warning p-4 transition hover:shadow-lift">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-foreground">Inventario #{i.numero} en curso</span>
                <span className="text-sm tabular-nums text-muted-foreground">{pct(i)} %</span>
              </div>
              <div className="text-xs text-muted-foreground">{alcance(i)} · abierto el {fecha(i.fecha)}</div>
              <div className="mt-3 h-2 overflow-hidden rounded-full bg-muted"><div className="svi-barra-h h-2 rounded-full bg-primary" style={{ width: `${pct(i)}%` }} /></div>
              <div className="mt-1.5 text-xs tabular-nums text-muted-foreground">{numero(i.medidas)} de {numero(i.vasijas)} vasijas medidas · tocá para seguir midiendo</div>
            </Link>
          ))}
        </div>
      )}

      <h2 className="mb-3 font-display text-2xl font-semibold text-foreground">Inventarios</h2>
      <ListaAdaptable
        vacio={!todos.length ? <Vacio titulo="Todavía no se hizo ningún inventario" texto={enologo ? 'Abrí el primero con «Abrir un inventario».' : undefined} /> : undefined}
        tabla={
          <table className="w-full text-sm">
            <thead className="text-left text-[11px] uppercase tracking-[0.1em] text-muted-foreground">
              <tr className="border-b border-border"><th className="px-4 py-3">Nº</th><th className="px-4 py-3">Fecha</th><th className="px-4 py-3">Alcance</th><th className="px-4 py-3">Estado</th><th className="px-4 py-3 text-right">Medidas</th><th className="px-4 py-3 text-right">Sistema</th><th className="px-4 py-3 text-right">Medido</th><th className="px-4 py-3 text-right">Diferencia</th><th className="px-4 py-3">Ajuste</th><th className="px-4 py-3">Por</th></tr>
            </thead>
            <tbody className="divide-y divide-border">
              {todos.map((i) => {
                const dif = i.estado === 'cerrado' ? Number(i.diferencia ?? 0) : null;
                return (
                  <tr key={i.id} className={i.estado === 'anulado' ? 'text-muted-foreground' : 'hover:bg-accent/40'}>
                    <td className="px-4 py-3"><Link href={`/bodega/inventario/${i.id}`} className="font-medium text-primary hover:underline">{i.numero}</Link></td>
                    <td className="whitespace-nowrap px-4 py-3 tabular-nums">{fecha(i.fecha)}</td>
                    <td className="px-4 py-3">{alcance(i)}</td>
                    <td className="px-4 py-3"><Insignia tono={tonoEstado(i.estado)} punto>{et(i.estado)}</Insignia></td>
                    <td className="px-4 py-3 text-right tabular-nums">{numero(i.medidas)} / {numero(i.vasijas)}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">{litros(i.litros_sistema)}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">{i.litros_medidos == null ? '—' : litros(i.litros_medidos)}</td>
                    <td className={`whitespace-nowrap px-4 py-3 text-right tabular-nums ${dif ? (dif > 0 ? 'text-success' : 'text-destructive') : ''}`}>{dif === null ? '—' : difTexto(dif)}</td>
                    <td className="px-4 py-3">{i.ajuste_numero ? <Link href={`/bodega/movimientos?n=${i.ajuste_numero}`} className="text-primary hover:underline">Nº {i.ajuste_numero}</Link> : '—'}</td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">{i.creado_por_nombre}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        }
        tarjetas={todos.map((i) => {
          const dif = i.estado === 'cerrado' ? Number(i.diferencia ?? 0) : null;
          return (
            <li key={i.id}>
              <FilaTarjeta href={`/bodega/inventario/${i.id}`} titulo={<><span className="font-normal text-muted-foreground">Nº {i.numero} · </span>{alcance(i)}</>}
                detalle={`${numero(i.medidas)} de ${numero(i.vasijas)} vasijas medidas`} estado={<Insignia tono={tonoEstado(i.estado)} punto>{et(i.estado)}</Insignia>}
                cifra={dif === null ? fecha(i.fecha) : difTexto(dif)} subcifra={dif === null ? undefined : fecha(i.fecha)} />
            </li>
          );
        })} />

      <Paginador total={count ?? 0} pagina={pagina} porPagina={POR_PAGINA} href={(n) => (n > 1 ? `/bodega/inventario?pagina=${n}` : '/bodega/inventario')} />

      {enologo && sp.nuevo === '1' && (
        <Hoja cerrar="/bodega/inventario" sobre="Inventario físico" titulo="Abrir un inventario"
          bajada="Se copia el saldo de cada vasija. Mientras esté abierto no conviene mover vino de una vasija ya medida (si pasa, hay que volver a medirla)."
          pie={<PieRegistrar cerrar="/bodega/inventario" form="form-inventario" guardar="Abrir" />}>
          <form id="form-inventario" action={abrirInventario} className="space-y-4">
            <Campo etiqueta="Qué se cuenta">
              <select name="alcance" className={CAMPO}>
                <option value="">Toda la bodega</option>
                {(ests ?? []).map((e) => (
                  <optgroup key={e.id} label={e.nombre}>
                    <option value={`e:${e.id}`}>{e.nombre} (todo el establecimiento)</option>
                    {(secs ?? []).filter((s) => s.establecimiento_id === e.id).map((s) => <option key={s.id} value={`s:${s.id}`}>{e.nombre} · {s.nombre}</option>)}
                  </optgroup>
                ))}
              </select>
            </Campo>
            <Campo etiqueta="Fecha"><input type="date" name="fecha" defaultValue={hoy()} className={CAMPO} /></Campo>
            <Campo etiqueta="Notas"><input name="notas" className={CAMPO} placeholder="Cierre de ejercicio, control mensual…" /></Campo>
          </form>
        </Hoja>
      )}
    </div>
  );
}
