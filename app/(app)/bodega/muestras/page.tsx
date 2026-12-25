import Link from 'next/link';
import { traerTodo } from '@/lib/traer-todo';
import { Plus } from 'lucide-react';
import { sesionBodega } from '@/lib/auth';
import { COLORES_VINO, ETAPAS_MUESTRA, et, fecha, hoy, litros, numero } from '@/lib/format';
import { Aviso } from '@/components/ui';
import { BOTON, Encabezado, Vacio } from '@/components/svi/pagina';
import { Insignia } from '@/components/svi/insignias';
import { tonoEstado } from '@/components/svi/tonos';
import { BarraLista, Chip, FilaTarjeta, ListaAdaptable, armarUrl } from '@/components/svi/lista';
import { flecha, valorAnalisis } from '../analisis/valor';
import { precioTexto, vino, type Muestra, type Precio } from './tipos';

// Muestras de vino a granel (estilo Administración): búsqueda, chips por etapa, color y orden;
// el comparativo en PC y tarjetas en el celular. La ficha completa sigue en /bodega/muestras/[id].
const CLAVE = [
  { codigo: 'alcohol', titulo: 'Alc.', dec: 1 },
  { codigo: 'acidez_volatil', titulo: 'AV', dec: 2 },
  { codigo: 'acidez_total', titulo: 'AT', dec: 2 },
  { codigo: 'ph', titulo: 'pH', dec: 2 },
  { codigo: 'azucar', titulo: 'Azúc.', dec: 1 },
  { codigo: 'so2_libre', titulo: 'SO₂ L', dec: 0 },
];
const ABIERTAS = ['recibida', 'en_evaluacion', 'aprobada'];
const enEtapa = (m: Muestra, e: string) => (e === 'todas' ? true : e === 'abiertas' ? ABIERTAS.includes(m.etapa) : e === 'pendientes' ? ['recibida', 'en_evaluacion'].includes(m.etapa) : m.etapa === e);
type Sp = { ok?: string; error?: string; etapa?: string; color?: string; orden?: string; q?: string };

export default async function Muestras({ searchParams }: { searchParams: Promise<Sp> }) {
  const sp = await searchParams;
  const { supabase, interno, operaBodega } = await sesionBodega();
  const [{ data }, { data: pre }] = await Promise.all([
    // todas (se ordenan por puntaje o precio en pantalla): antes se cortaba en 500
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    traerTodo<any>(() => supabase.from('v_muestras_vino').select('*').order('fecha_recepcion', { ascending: false }).order('numero', { ascending: false }).order('id')).then((data) => ({ data })),
    interno ? traerTodo<Precio>(() => supabase.from('muestras_vino_precios').select('*').order('muestra_id')).then((data) => ({ data })) : Promise.resolve({ data: [] as Precio[] }),
  ]);
  const precios = new Map(((pre ?? []) as Precio[]).map((p) => [p.muestra_id, p]));
  const todas = (data ?? []) as Muestra[];
  const etapa = sp.etapa ?? 'abiertas';
  const q = (sp.q ?? '').trim().toLowerCase();
  const buscadas = todas.filter((m) => !q || [m.codigo, m.proveedor, m.varietal, m.origen].some((x) => x?.toLowerCase().includes(q)));
  const porEtapa = buscadas.filter((m) => enEtapa(m, etapa));
  let lista = porEtapa.filter((m) => !sp.color || m.color === sp.color);
  if (sp.orden === 'puntaje') lista = [...lista].sort((a, b) => (b.puntaje ?? -1) - (a.puntaje ?? -1));
  if (sp.orden === 'precio' && interno) lista = [...lista].sort((a, b) => (precios.get(a.id)?.precio_litro ?? Infinity) - (precios.get(b.id)?.precio_litro ?? Infinity));
  const hoyStr = hoy();
  const vencida = (m: Muestra) => !!m.oferta_vence && m.oferta_vence < hoyStr && ABIERTAS.includes(m.etapa);
  const base = { etapa: sp.etapa, color: sp.color, orden: sp.orden, q: sp.q };
  const url = armarUrl('/bodega/muestras', base);
  const ETAPAS = [['abiertas', 'Abiertas'], ['pendientes', 'Sin evaluar'], ...ETAPAS_MUESTRA.filter((e) => !['recibida', 'en_evaluacion'].includes(e)).map((e) => [e, et(e)]), ['todas', 'Todas']];
  const ORDEN = [['puntaje', 'Mejor puntaje'], ...(interno ? [['precio', 'Menor precio']] : [])];

  return (
    <div className="font-svi">
      <Encabezado sobre="Bodega · Calidad" titulo="Muestras de granel"
        bajada="Ofertas de vino de proveedores: se analiza, se cata, la aprueba o rechaza el enólogo y la compra la decide un administrador. Al comprar se compara con el vino que llega."
        acciones={operaBodega || interno ? <Link href="/bodega/muestras/nueva" className={BOTON.primario}><Plus className="h-4 w-4" aria-hidden /> Nueva muestra</Link> : undefined} />
      <Aviso sp={sp} />
      <BarraLista ruta="/bodega/muestras" params={base} q={sp.q} placeholder="Buscá por proveedor, varietal, origen o código…"
        total={<>{lista.length} {lista.length === 1 ? 'muestra' : 'muestras'}</>}
        chips={<>
          {ETAPAS.map(([e, t]) => <Chip key={e} href={url({ etapa: e === 'abiertas' || etapa === e ? undefined : e })} activo={etapa === e && e !== 'abiertas'}>{t} <span className="tabular-nums opacity-70">{buscadas.filter((m) => enEtapa(m, e)).length}</span></Chip>)}
          <span className="mx-1 self-center text-muted-foreground/50" aria-hidden>|</span>
          {COLORES_VINO.filter((c) => porEtapa.some((m) => m.color === c)).map((c) => <Chip key={c} href={url({ color: sp.color === c ? undefined : c })} activo={sp.color === c}>{et(c)}</Chip>)}
          <span className="mx-1 self-center text-muted-foreground/50" aria-hidden>|</span>
          {ORDEN.map(([o, t]) => <Chip key={o} href={url({ orden: sp.orden === o ? undefined : o })} activo={sp.orden === o}>{t}</Chip>)}
        </>} />

      <ListaAdaptable
        vacio={!lista.length ? <Vacio titulo="No hay muestras" texto={todas.length ? 'Probá con otro filtro o búsqueda.' : 'Cargá la primera con «Nueva muestra».'} /> : undefined}
        tabla={
          <table className="w-full text-sm">
            <thead className="text-left text-[11px] uppercase tracking-[0.1em] text-muted-foreground">
              <tr className="border-b border-border">
                <th className="px-4 py-3">Muestra</th><th className="px-3 py-3">Proveedor</th><th className="px-3 py-3">Vino</th><th className="px-3 py-3 text-right">Ofrecido</th>
                {CLAVE.map((c) => <th key={c.codigo} className="px-2 py-3 text-right">{c.titulo}</th>)}
                <th className="px-3 py-3 text-right">Cata</th><th className="px-2 py-3">Calif.</th>
                {interno && <th className="px-3 py-3 text-right">Precio</th>}
                <th className="px-3 py-3">Vence</th><th className="px-3 py-3">Estado</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {lista.map((m) => (
                <tr key={m.id} className="hover:bg-accent/40">
                  <td className="whitespace-nowrap px-4 py-3"><Link href={`/bodega/muestras/${m.id}`} className="font-medium text-primary hover:underline">{m.codigo}</Link><div className="text-xs text-muted-foreground">{fecha(m.fecha_recepcion)}</div></td>
                  <td className="px-3 py-3">{m.proveedor ?? '—'}</td>
                  <td className="px-3 py-3">{vino({ ...m, color: m.color ? et(m.color) : null })}{m.origen && <div className="text-xs text-muted-foreground">{m.origen}</div>}</td>
                  <td className="whitespace-nowrap px-3 py-3 text-right tabular-nums">{litros(m.litros_ofrecidos)}</td>
                  {CLAVE.map((c) => (
                    <td key={c.codigo} className={`whitespace-nowrap px-2 py-3 text-right tabular-nums ${m.alertas[c.codigo] ? 'font-semibold text-destructive' : ''}`}>
                      {m.valores[c.codigo] != null ? `${valorAnalisis(m.valores[c.codigo], c.dec)}${flecha(m.alertas[c.codigo])}` : '—'}
                    </td>
                  ))}
                  <td className="whitespace-nowrap px-3 py-3 text-right tabular-nums">{m.puntaje != null ? numero(m.puntaje) : '—'}{m.defectos.length > 0 && <div className="text-xs text-destructive">{m.defectos.map(et).join(', ')}</div>}</td>
                  <td className="px-2 py-3 text-center font-semibold">{m.calificacion ?? '—'}</td>
                  {interno && <td className="whitespace-nowrap px-3 py-3 text-right tabular-nums">{precioTexto(precios.get(m.id))}</td>}
                  <td className={`whitespace-nowrap px-3 py-3 tabular-nums ${vencida(m) ? 'font-medium text-destructive' : ''}`}>{m.oferta_vence ? fecha(m.oferta_vence) : '—'}</td>
                  <td className="px-3 py-3"><Insignia tono={tonoEstado(m.etapa)} punto>{et(m.etapa)}</Insignia></td>
                </tr>
              ))}
            </tbody>
          </table>
        }
        tarjetas={lista.map((m) => (
          <li key={m.id}>
            <FilaTarjeta href={`/bodega/muestras/${m.id}`}
              titulo={<><span className="font-normal text-muted-foreground">{m.codigo} · </span>{vino({ ...m, color: m.color ? et(m.color) : null })}</>}
              detalle={[m.proveedor, m.origen, interno ? precioTexto(precios.get(m.id)) : null].filter((x) => x && x !== '—').join(' · ')}
              estado={<>
                <Insignia tono={tonoEstado(m.etapa)} punto>{et(m.etapa)}</Insignia>
                {m.calificacion && <Insignia tono="vino">Calificación {m.calificacion}</Insignia>}
                {Object.keys(m.alertas).length > 0 && <Insignia tono="peligro">{Object.keys(m.alertas).length} fuera de límite</Insignia>}
                {m.defectos.length > 0 && <Insignia tono="peligro">{m.defectos.map(et).join(', ')}</Insignia>}
                {vencida(m) && <Insignia tono="peligro">Oferta vencida</Insignia>}
              </>}
              cifra={litros(m.litros_ofrecidos)} subcifra={m.puntaje != null ? `${numero(m.puntaje)} pts` : fecha(m.fecha_recepcion)} />
          </li>
        ))} />
    </div>
  );
}
