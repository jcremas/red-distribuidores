import Link from 'next/link';
import { traerTodo } from '@/lib/traer-todo';
import { Container, Droplets, Gauge, Plus, QrCode, Wine } from 'lucide-react';
import { sesionBodega } from '@/lib/auth';
import { et, litros, numero } from '@/lib/format';
import { Aviso } from '@/components/ui';
import { ExportarCSV } from '@/components/client';
import { BOTON, Encabezado, Vacio } from '@/components/svi/pagina';
import { Kpi } from '@/components/svi/kpi';
import { Insignia, PuntoVino } from '@/components/svi/insignias';
import type { Tono } from '@/components/svi/tonos';
import { Dato, Hoja, NumeroGrande } from '@/components/svi/hoja';
import { BarraLista, Chip, FilaTarjeta, ListaAdaptable, SelectorVista, armarUrl } from '@/components/svi/lista';
import { LeyendaVino, MapaEstablecimientos } from '@/components/svi/mapa-nave';
import { agruparMapa, type VasijaMapaFila } from '@/lib/mapa-vasijas';
import { FormVasija, type Sector } from './form-vasija';

// Vasijas (estilo Administración): indicadores, búsqueda, chips por situación y por tipo, tabla (PC) o
// tarjetas (celular), ficha lateral ?ver= y alta en panel (?nueva=1). La ficha completa (aforo, edición,
// historial) sigue en /bodega/vasijas/[id].
type Sp = { ok?: string; error?: string; tipo?: string; f?: string; ver?: string; q?: string; nueva?: string; vista?: string };
type V = {
  id: string; codigo: string; establecimiento: string; sector: string; tipo: string; grupo: string | null; capacidad_l: number;
  litros: number; ocupacion_pct: number; lote_id: string | null; lote_codigo: string | null; lote_nombre: string | null; lote_color: string | null;
  estado: string; limpia: boolean; activo: boolean; material: string | null; control_temperatura: boolean; propietario: string | null; reservado: number | null;
};
const SITUACION: { id: string; texto: string; f: (v: V) => boolean }[] = [
  { id: 'todas', texto: 'Todas', f: () => true },
  { id: 'con_vino', texto: 'Con vino', f: (v) => Number(v.litros) > 0 },
  { id: 'vacias', texto: 'Vacías', f: (v) => !(Number(v.litros) > 0) },
  { id: 'sin_lavar', texto: 'Vacías sin lavar', f: (v) => !(Number(v.litros) > 0) && !v.limpia },
  { id: 'no_operativas', texto: 'No operativas', f: (v) => v.estado !== 'operativa' },
];
const TONO_ESTADO: Record<string, Tono> = { operativa: 'ok', en_limpieza: 'alerta', en_reparacion: 'alerta', fuera_servicio: 'peligro' };

function Barra({ pct }: { pct: number }) {
  const p = Math.max(0, Math.min(100, Number(pct) || 0));
  return (
    <span className="inline-flex items-center gap-2">
      <span className="inline-block h-2 w-20 overflow-hidden rounded-full bg-muted"><span className="svi-barra-h block h-2 rounded-full bg-primary" style={{ width: `${p}%` }} /></span>
      <span className="text-xs tabular-nums text-muted-foreground">{Math.round(p)} %</span>
    </span>
  );
}

export default async function Vasijas({ searchParams }: { searchParams: Promise<Sp> }) {
  const sp = await searchParams;
  const { supabase, enologo } = await sesionBodega();
  const bajas = sp.f === 'bajas';
  const [{ data: vs }, { data: secs }, { count: nBajas }] = await Promise.all([
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    traerTodo<any>(() => supabase.from('v_vasijas').select('*').eq('activo', !bajas).order('establecimiento').order('sector_orden').order('orden').order('codigo').order('id')).then((data) => ({ data })),
    supabase.from('sectores').select('id,nombre,activo,establecimientos(nombre)').eq('activo', true).order('orden'),
    supabase.from('vasijas').select('id', { count: 'exact', head: true }).eq('activo', false),
  ]);
  const sectores: Sector[] = (secs ?? []).map((s) => ({ id: s.id, nombre: s.nombre, establecimiento: (s.establecimientos as unknown as { nombre: string } | null)?.nombre ?? '' }));
  const todas = (vs ?? []) as V[];
  const texto = (sp.q ?? '').trim().toLowerCase();
  const buscadas = todas.filter((v) => !texto || [v.codigo, v.lote_codigo, v.lote_nombre, v.grupo, v.sector, v.establecimiento].some((x) => x?.toLowerCase().includes(texto)));
  const sit = SITUACION.find((x) => x.id === sp.f) ?? SITUACION[0];
  const porSit = buscadas.filter(sit.f);
  const filas = porSit.filter((v) => !sp.tipo || v.tipo === sp.tipo);
  const tipos = [...new Set(porSit.map((v) => v.tipo))];
  const base = { f: sp.f, tipo: sp.tipo, q: sp.q, ver: sp.ver, vista: sp.vista };
  const url = armarUrl('/bodega/vasijas', base);
  const enMapa = sp.vista === 'mapa';
  const lista = url({ ver: undefined, nueva: undefined });
  const sel = sp.ver ? todas.find((v) => v.id === sp.ver) : undefined;
  const cap = filas.reduce((a, v) => a + Number(v.capacidad_l), 0);
  const vino = filas.reduce((a, v) => a + Number(v.litros), 0);
  const conVino = filas.filter((v) => Number(v.litros) > 0).length;

  const Lote = ({ v }: { v: V }) => (v.lote_id
    ? <span className="inline-flex items-center gap-1.5"><PuntoVino color={v.lote_color} />{v.lote_codigo}</span>
    : <span className="text-muted-foreground">{v.limpia ? 'Vacía, limpia' : 'Vacía'}</span>);

  return (
    <div className="font-svi">
      <Encabezado sobre="Bodega" titulo="Vasijas" bajada="Piletas, tanques, barricas y demás recipientes, con lo que tienen adentro"
        acciones={<>
          <Link href="/bodega/vasijas/etiquetas" className={BOTON.borde}><QrCode className="h-4 w-4" aria-hidden /> Etiquetas QR</Link>
          <ExportarCSV nombre="vasijas" filas={filas.map((v) => ({ Codigo: v.codigo, Establecimiento: v.establecimiento, Sector: v.sector, Tipo: et(v.tipo), Capacidad_L: v.capacidad_l, Litros: v.litros, Ocupacion_pct: v.ocupacion_pct, Lote: v.lote_codigo ?? '', Estado: et(v.estado) }))} />
          {enologo && <Link href={url({ nueva: '1', ver: undefined })} scroll={false} className={BOTON.primario}><Plus className="h-4 w-4" aria-hidden /> Nueva vasija</Link>}
        </>} />
      <Aviso sp={sp} />

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi orden={0} etiqueta={bajas ? 'Dadas de baja' : 'Vasijas'} icono={Container} valor={numero(filas.length)} detalle={`${conVino} con vino`} />
        <Kpi orden={1} etiqueta="Capacidad" icono={Gauge} valor={numero(Math.round(cap))} unidad="L" />
        <Kpi orden={2} etiqueta="Vino adentro" icono={Wine} valor={numero(Math.round(vino))} unidad="L" />
        <Kpi orden={3} etiqueta="Ocupación" icono={Droplets} valor={cap ? `${Math.round((vino / cap) * 100)} %` : '—'} detalle={`${numero(Math.round(cap - vino))} L libres`} />
      </div>

      <BarraLista ruta="/bodega/vasijas" params={base} q={sp.q} placeholder="Buscá por código, lote, grupo o sector…"
        total={<>{filas.length} {filas.length === 1 ? 'vasija' : 'vasijas'}</>}
        acciones={<SelectorVista lista={!enMapa} textoTarjetas="Mapa" hrefTarjetas={url({ vista: 'mapa', ver: undefined })} hrefLista={url({ vista: undefined, ver: undefined })} />}
        chips={<>
          {SITUACION.map((x) => (
            <Chip key={x.id} href={url({ f: x.id === 'todas' || sit.id === x.id ? undefined : x.id, tipo: undefined, ver: undefined })} activo={!bajas && sit.id === x.id && x.id !== 'todas'}>
              {x.texto} {!bajas && <span className="tabular-nums opacity-70">{buscadas.filter(x.f).length}</span>}
            </Chip>
          ))}
          <Chip href={url({ f: bajas ? undefined : 'bajas', tipo: undefined, ver: undefined })} activo={bajas}>Dadas de baja <span className="tabular-nums opacity-70">{nBajas ?? 0}</span></Chip>
          {tipos.length > 1 && <span className="mx-1 self-center text-muted-foreground/50" aria-hidden>|</span>}
          {tipos.length > 1 && tipos.map((t) => (
            <Chip key={t} href={url({ tipo: sp.tipo === t ? undefined : t, ver: undefined })} activo={sp.tipo === t}>{et(t)} <span className="tabular-nums opacity-70">{porSit.filter((v) => v.tipo === t).length}</span></Chip>
          ))}
        </>} />

      {enMapa ? (!filas.length ? <section className="card-soft p-5"><Vacio titulo="No hay vasijas" texto="Probá con otro filtro o búsqueda." /></section> : (
        <>
          <div className="mb-4"><LeyendaVino /></div>
          <MapaEstablecimientos mapa={agruparMapa(filas as unknown as VasijaMapaFila[])} />
        </>
      )) : <ListaAdaptable
        vacio={!filas.length ? <Vacio titulo="No hay vasijas" texto={todas.length ? 'Probá con otro filtro o búsqueda.' : enologo ? 'Creá la primera con «Nueva vasija».' : undefined} /> : undefined}
        tabla={
          <table className="w-full text-sm">
            <thead className="text-left text-[11px] uppercase tracking-[0.1em] text-muted-foreground">
              <tr className="border-b border-border"><th className="px-4 py-3">Código</th><th className="px-4 py-3">Ubicación</th><th className="px-4 py-3">Tipo</th><th className="px-4 py-3 text-right">Capacidad</th><th className="px-4 py-3 text-right">Vino</th><th className="px-4 py-3">Ocupación</th><th className="px-4 py-3">Lote</th><th className="px-4 py-3">Estado</th></tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filas.map((v) => (
                <tr key={v.id} className={`hover:bg-accent/40 ${sel?.id === v.id ? 'bg-primary/5' : ''} ${v.activo ? '' : 'opacity-60'}`}>
                  <td className="px-4 py-3"><Link href={url({ ver: v.id })} scroll={false} className="font-medium text-primary hover:underline">{v.codigo}</Link></td>
                  <td className="px-4 py-3 text-muted-foreground">{v.establecimiento} · {v.sector}</td>
                  <td className="px-4 py-3">{et(v.tipo)}{v.grupo && <span className="text-xs text-muted-foreground"> · {v.grupo}</span>}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{litros(v.capacidad_l)}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{Number(v.litros) ? litros(v.litros) : '—'}</td>
                  <td className="px-4 py-3"><Barra pct={v.ocupacion_pct} /></td>
                  <td className="px-4 py-3"><Lote v={v} /></td>
                  <td className="px-4 py-3"><Insignia tono={TONO_ESTADO[v.estado] ?? 'neutro'} punto>{et(v.estado)}</Insignia></td>
                </tr>
              ))}
            </tbody>
          </table>
        }
        tarjetas={filas.map((v) => (
          <li key={v.id}>
            <FilaTarjeta href={url({ ver: v.id })} activa={sel?.id === v.id}
              titulo={<span className="inline-flex items-center gap-1.5">{v.codigo}{v.lote_id && <span className="font-normal text-muted-foreground">· <Lote v={v} /></span>}</span>}
              detalle={`${et(v.tipo)} · ${v.establecimiento} · ${v.sector}`}
              estado={v.estado !== 'operativa' || !v.lote_id ? <>
                {v.estado !== 'operativa' && <Insignia tono={TONO_ESTADO[v.estado] ?? 'neutro'} punto>{et(v.estado)}</Insignia>}
                {!v.lote_id && <Insignia tono={v.limpia ? 'neutro' : 'alerta'}>{v.limpia ? 'Vacía, limpia' : 'Vacía sin lavar'}</Insignia>}
              </> : undefined}
              cifra={Number(v.litros) ? litros(v.litros) : '—'} subcifra={`${Math.round(Number(v.ocupacion_pct) || 0)} % de ${litros(v.capacidad_l)}`} />
          </li>
        ))} />}

      {sel && (
        <Hoja cerrar={lista} sobre={`${et(sel.tipo)} · ${sel.establecimiento} · ${sel.sector}`} titulo={sel.codigo}
          insignias={<><Insignia tono={TONO_ESTADO[sel.estado] ?? 'neutro'} punto>{et(sel.estado)}</Insignia>{!sel.activo && <Insignia>Dada de baja</Insignia>}</>}
          pie={<Link href={`/bodega/vasijas/${sel.id}`} className={`${BOTON.primario} flex-1`}>Abrir la vasija</Link>}>
          <div className="grid grid-cols-2 gap-3">
            <NumeroGrande etiqueta="Vino adentro" valor={numero(Number(sel.litros) || 0)} unidad="L" />
            <NumeroGrande etiqueta="Capacidad" valor={numero(sel.capacidad_l)} unidad="L" />
          </div>
          <Barra pct={sel.ocupacion_pct} />
          <dl className="grid grid-cols-2 gap-4">
            <Dato etiqueta="Lote">{sel.lote_id ? <Link href={`/bodega/lotes/${sel.lote_id}`} className="text-primary hover:underline"><Lote v={sel} /></Link> : <Lote v={sel} />}</Dato>
            <Dato etiqueta="Dueño del vino">{sel.lote_id ? sel.propietario ?? 'Propio' : '—'}</Dato>
            {Number(sel.reservado) > 0 && <Dato etiqueta="Reservado">{litros(sel.reservado)}</Dato>}
            <Dato etiqueta="Grupo">{sel.grupo ?? '—'}</Dato>
            <Dato etiqueta="Material">{sel.material ?? '—'}</Dato>
            <Dato etiqueta="Control de temperatura">{sel.control_temperatura ? 'Sí' : 'No'}</Dato>
          </dl>
          <p className="text-sm text-muted-foreground">En la vasija: tabla de aforo, datos de barrica, historial de movimientos y edición.</p>
        </Hoja>
      )}

      {enologo && sp.nueva === '1' && (
        <Hoja cerrar={lista} sobre="Vasijas" titulo="Nueva vasija" ancho="lg"
          pie={sectores.length ? <><Link href={lista} scroll={false} className={`${BOTON.borde} flex-1`}>Cancelar</Link><button form="form-vasija" className={`${BOTON.primario} flex-1`}>Crear vasija</button></> : undefined}>
          {sectores.length
            ? <FormVasija id="form-vasija" sectores={sectores} editable compacto />
            : <Vacio titulo="Falta un sector" texto={<>Primero creá un establecimiento y un sector en <Link href="/bodega/establecimientos" className="text-primary hover:underline">Establecimientos</Link>.</>} />}
        </Hoja>
      )}
    </div>
  );
}
