import Link from 'next/link';
import { RepeticionTrasvase } from '@/components/svi/trasvase';
import { CalendarRange, Plus } from 'lucide-react';
import { sesionBodega } from '@/lib/auth';
import { et, fecha, litros, TIPOS_MOV_VINO } from '@/lib/format';
import { Aviso } from '@/components/ui';
import { Enviar, ExportarCSV } from '@/components/client';
import { BOTON, Encabezado, Vacio } from '@/components/svi/pagina';
import { Insignia } from '@/components/svi/insignias';
import type { Tono } from '@/components/svi/tonos';
import { CAMPO, Campo, Dato, Hoja } from '@/components/svi/hoja';
import { BarraLista, Chip, FilaTarjeta, ListaAdaptable, armarUrl } from '@/components/svi/lista';
import { anularMovimientoVino, confirmarMovimientoVino } from '../acciones';

// Movimientos de vino (estilo Administración): pendientes de confirmar arriba, búsqueda (número, lote,
// motivo), chips por estado y por tipo, período en un desplegable, tabla (PC) o tarjetas (celular) y
// ficha lateral ?ver= con el detalle y Anular. Lo confirmado se anula con un contramovimiento.
type Sp = { ok?: string; error?: string; estado?: string; tipo?: string; n?: string; desde?: string; hasta?: string; q?: string; ver?: string };
type M = {
  id: string; numero: number; fecha_efecto: string; tipo: string; merma_tipo: string | null; estado: string; anulado_por_mov: string | null;
  resumen: string | null; detalle: unknown; litros_salen: number | null; litros_entran: number | null; motivo: string | null; notas: string | null;
  motivo_anulacion: string | null; creado_por: string | null; creado_por_nombre: string | null; lotes: string | null;
};
const TIPOS = TIPOS_MOV_VINO.concat('cambio_dueno', 'anulacion');
const ESTADOS = [['pendiente', 'Pendientes'], ['confirmado', 'Confirmados'], ['anulado', 'Anulados']] as const;
const anulado = (m: M) => m.estado === 'anulado' || !!m.anulado_por_mov;
const tono = (m: M): Tono => (anulado(m) ? 'neutro' : m.estado === 'pendiente' ? 'alerta' : 'ok');
const Estado = ({ m }: { m: M }) => <Insignia tono={tono(m)} punto>{anulado(m) ? 'Anulado' : et(m.estado)}</Insignia>;
const cantidad = (m: M) => litros(m.litros_salen ?? m.litros_entran ?? 0);

export default async function Movimientos({ searchParams }: { searchParams: Promise<Sp> }) {
  const sp = await searchParams;
  const { supabase, enologo, operaBodega, perfil } = await sesionBodega();
  const n = sp.n ?? (sp.q && /^\d+$/.test(sp.q.trim()) ? sp.q.trim() : undefined);
  let q = supabase.from('v_movimientos_vino').select('*').order('numero', { ascending: false }).limit(300);
  if (sp.estado === 'anulado') q = q.or('estado.eq.anulado,anulado_por_mov.not.is.null');
  else if (sp.estado === 'pendiente' || sp.estado === 'confirmado') q = q.eq('estado', sp.estado);
  if (sp.tipo && TIPOS.includes(sp.tipo)) q = q.eq('tipo', sp.tipo);
  if (n && /^\d+$/.test(n)) q = q.eq('numero', Number(n));
  if (sp.desde) q = q.gte('fecha_efecto', sp.desde);
  if (sp.hasta) q = q.lte('fecha_efecto', sp.hasta);
  const [{ data: movs }, { data: pend }, { data: elegido }] = await Promise.all([
    q,
    supabase.from('v_movimientos_vino').select('*').eq('estado', 'pendiente').order('numero'),
    sp.ver ? supabase.from('v_movimientos_vino').select('*').eq('id', sp.ver).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const texto = n ? '' : (sp.q ?? '').trim().toLowerCase();
  const filas = ((movs ?? []) as M[]).filter((m) => !texto || [m.lotes, m.resumen, m.motivo, m.notas, m.creado_por_nombre, et(m.tipo)].some((x) => x?.toLowerCase().includes(texto)));
  const pendientes = (pend ?? []) as M[];
  const base = { estado: sp.estado, tipo: sp.tipo, desde: sp.desde, hasta: sp.hasta, q: sp.q, n: sp.n, ver: sp.ver };
  const url = armarUrl('/bodega/movimientos', base);
  const lista = url({ ver: undefined });
  const sel = elegido as M | null;
  const periodo = sp.desde || sp.hasta;

  return (
    <div className="font-svi">
      <Encabezado sobre="Bodega" titulo="Movimientos de vino"
        bajada="Todo lo que le pasa al vino queda registrado acá. Lo confirmado no se borra: se anula con un contramovimiento."
        acciones={<>
          <ExportarCSV nombre="movimientos-vino" filas={filas.map((m) => ({ Numero: m.numero, Fecha: m.fecha_efecto, Tipo: et(m.tipo), Estado: m.anulado_por_mov ? 'Anulado' : et(m.estado), Lotes: m.lotes ?? '', Detalle: m.resumen ?? '', Motivo: m.motivo ?? '', Por: m.creado_por_nombre ?? '' }))} />
          {operaBodega && <Link href="/bodega/movimientos/nuevo" className={BOTON.primario}><Plus className="h-4 w-4" aria-hidden /> Registrar movimiento</Link>}
        </>} />
      <Aviso sp={sp} />
      {sp.ok && <RepeticionTrasvase />}

      {!!pendientes.length && (
        <section className="mb-6 rounded-xl border border-border border-l-4 border-l-warning bg-card p-4 shadow-soft">
          <h2 className="text-sm font-semibold text-foreground">Pendientes de confirmación ({pendientes.length})</h2>
          <p className="mb-2 text-sm text-muted-foreground">{enologo ? 'Revisá y confirmá lo que cargaron los operarios. Mientras están pendientes, los litros que salen quedan reservados.' : 'Esperan la confirmación del enólogo.'}</p>
          <ul className="divide-y divide-border">
            {pendientes.map((m) => (
              <li key={m.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <Link href={url({ ver: m.id })} scroll={false} className="min-w-0 flex-1 text-sm">
                  <span className="block font-medium text-foreground">Nº {m.numero} · {et(m.tipo)} · {fecha(m.fecha_efecto)}</span>
                  <span className="block text-xs text-muted-foreground">{[m.resumen, m.creado_por_nombre && `Cargó ${m.creado_por_nombre}`].filter(Boolean).join(' · ')}</span>
                </Link>
                {enologo && (
                  <form action={confirmarMovimientoVino}>
                    <input type="hidden" name="id" value={m.id} /><input type="hidden" name="volver" value={lista} />
                    <Enviar>Confirmar</Enviar>
                  </form>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      <BarraLista ruta="/bodega/movimientos" params={base} q={sp.q} placeholder="Buscá por número, lote, motivo o persona…"
        total={<>{filas.length} {filas.length === 1 ? 'movimiento' : 'movimientos'}{filas.length === 300 ? ' (los últimos 300)' : ''}</>}
        acciones={
          <details className="relative">
            <summary className={`${BOTON.borde} cursor-pointer list-none ${periodo ? 'border-primary text-primary' : ''}`}><CalendarRange className="h-4 w-4" aria-hidden />{periodo ? `${sp.desde ? fecha(sp.desde) : '…'} – ${sp.hasta ? fecha(sp.hasta) : '…'}` : 'Período'}</summary>
            <form action="/bodega/movimientos" className="absolute right-0 z-20 mt-2 w-72 space-y-3 rounded-xl border border-border bg-card p-4 shadow-lift">
              {Object.entries({ estado: sp.estado, tipo: sp.tipo, q: sp.q }).filter(([, v]) => v).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
              <Campo etiqueta="Desde"><input type="date" name="desde" defaultValue={sp.desde} className={CAMPO} /></Campo>
              <Campo etiqueta="Hasta"><input type="date" name="hasta" defaultValue={sp.hasta} className={CAMPO} /></Campo>
              <button className={`${BOTON.primario} w-full`}>Aplicar</button>
            </form>
          </details>
        }
        chips={<>
          {ESTADOS.map(([e, t]) => <Chip key={e} href={url({ estado: sp.estado === e ? undefined : e, ver: undefined })} activo={sp.estado === e}>{t}{e === 'pendiente' && pendientes.length ? <span className="tabular-nums opacity-70">{pendientes.length}</span> : null}</Chip>)}
          <span className="mx-1 self-center text-muted-foreground/50" aria-hidden>|</span>
          {(sp.tipo ? [sp.tipo] : ['trasiego', 'corte', 'tratamiento', 'merma', 'ingreso', 'salida', 'ajuste']).map((t) => (
            <Chip key={t} href={url({ tipo: sp.tipo === t ? undefined : t, ver: undefined })} activo={sp.tipo === t}>{et(t)}</Chip>
          ))}
        </>} />

      <ListaAdaptable
        vacio={!filas.length ? <Vacio titulo="No hay movimientos" texto="Probá con otro filtro o búsqueda." /> : undefined}
        tabla={
          <table className="w-full text-sm">
            <thead className="text-left text-[11px] uppercase tracking-[0.1em] text-muted-foreground">
              <tr className="border-b border-border"><th className="px-4 py-3">Nº</th><th className="px-4 py-3">Fecha</th><th className="px-4 py-3">Tipo</th><th className="px-4 py-3">Detalle</th><th className="px-4 py-3 text-right">Litros</th><th className="px-4 py-3">Por</th><th className="px-4 py-3">Estado</th></tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filas.map((m) => (
                <tr key={m.id} className={`hover:bg-accent/40 ${sel?.id === m.id ? 'bg-primary/5' : ''} ${anulado(m) ? 'text-muted-foreground' : ''}`}>
                  <td className="px-4 py-3"><Link href={url({ ver: m.id })} scroll={false} className="font-medium text-primary hover:underline">{m.numero}</Link></td>
                  <td className="whitespace-nowrap px-4 py-3 tabular-nums">{fecha(m.fecha_efecto)}</td>
                  <td className="px-4 py-3">{et(m.tipo)}{m.merma_tipo && <span className="text-xs text-muted-foreground"> · {et(m.merma_tipo)}</span>}</td>
                  <td className="max-w-md px-4 py-3 text-xs">{m.resumen}{m.motivo && <div className="text-muted-foreground">{m.motivo}</div>}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">{cantidad(m)}</td>
                  <td className="px-4 py-3 text-xs text-muted-foreground">{m.creado_por_nombre}</td>
                  <td className="px-4 py-3"><Estado m={m} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        }
        tarjetas={filas.map((m) => (
          <li key={m.id}>
            <FilaTarjeta href={url({ ver: m.id })} activa={sel?.id === m.id}
              titulo={<><span className="font-normal text-muted-foreground">Nº {m.numero} · </span>{et(m.tipo)}</>}
              detalle={m.resumen ?? m.lotes ?? ''} estado={<Estado m={m} />}
              cifra={cantidad(m)} subcifra={fecha(m.fecha_efecto)} />
          </li>
        ))} />

      {sel && <FichaMovimiento m={sel} volver={url({})} cerrar={lista} enologo={enologo} esAutor={sel.creado_por === perfil.id} />}
    </div>
  );
}

function FichaMovimiento({ m, volver, cerrar, enologo, esAutor }: { m: M; volver: string; cerrar: string; enologo: boolean; esAutor: boolean }) {
  const det = m.detalle as { producto?: string; dosis?: string; unidad?: string } | null;
  const puedeConfirmar = enologo && m.estado === 'pendiente';
  const puedeDescartar = m.estado === 'pendiente' && (enologo || esAutor);
  const puedeAnular = enologo && m.estado === 'confirmado' && !m.anulado_por_mov && m.tipo !== 'anulacion';
  const ocultos = <><input type="hidden" name="id" value={m.id} /><input type="hidden" name="volver" value={volver} /></>;
  return (
    <Hoja cerrar={cerrar} sobre={`Movimiento Nº ${m.numero}`} titulo={`${et(m.tipo)}${m.merma_tipo ? ` · ${et(m.merma_tipo)}` : ''}`} insignias={<Estado m={m} />}>
      <dl className="grid grid-cols-2 gap-4">
        <Dato etiqueta="Fecha">{fecha(m.fecha_efecto)}</Dato>
        <Dato etiqueta="Litros">{cantidad(m)}</Dato>
        <div className="col-span-2"><Dato etiqueta="Lotes">{m.lotes ?? '—'}</Dato></div>
        <Dato etiqueta="Cargó">{m.creado_por_nombre ?? '—'}</Dato>
        {det?.producto && <Dato etiqueta="Producto">{det.producto} {det.dosis} {det.unidad}</Dato>}
      </dl>
      {m.resumen && <p className="rounded-lg bg-muted/50 p-3 text-sm text-foreground">{m.resumen}</p>}
      {(m.motivo || m.notas) && <p className="text-sm text-muted-foreground">{[m.motivo, m.notas].filter(Boolean).join(' · ')}</p>}
      {m.motivo_anulacion && <p className="text-sm text-destructive">Anulado: {m.motivo_anulacion}</p>}

      {puedeConfirmar && <form action={confirmarMovimientoVino}>{ocultos}<Enviar>Confirmar</Enviar></form>}
      {(puedeDescartar || puedeAnular) && (
        <form action={anularMovimientoVino} className="space-y-2 rounded-xl border border-border p-4">
          {ocultos}
          <Campo etiqueta={puedeAnular ? 'Motivo de la anulación' : 'Motivo para descartarlo'}><input name="motivo" required className={CAMPO} /></Campo>
          <Enviar variante="peligro" confirmar={puedeAnular ? `¿Anular el movimiento Nº ${m.numero}? Se registra un contramovimiento que lo compensa.` : undefined}>{puedeAnular ? 'Anular' : 'Descartar'}</Enviar>
          {puedeAnular && <p className="text-xs text-muted-foreground">Se registra un contramovimiento; solo se puede si nada posterior tocó esos lotes.</p>}
        </form>
      )}
    </Hoja>
  );
}
