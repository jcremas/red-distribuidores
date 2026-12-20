import Link from 'next/link';
import { sesionBodega } from '@/lib/auth';
import { COLORES_VINO, ETAPAS_MUESTRA, et, fecha, hoy, litros, numero } from '@/lib/format';
import { Aviso, Badge, BotonLink, Card, PageHeader, Tabla, Vacio } from '@/components/ui';
import { flecha, valorAnalisis } from '../analisis/valor';
import { precioTexto, vino, type Muestra, type Precio } from './tipos';

// Parámetros que se muestran en el comparativo (los demás se ven en la ficha)
const CLAVE = [
  { codigo: 'alcohol', titulo: 'Alc.', dec: 1 },
  { codigo: 'acidez_volatil', titulo: 'AV', dec: 2 },
  { codigo: 'acidez_total', titulo: 'AT', dec: 2 },
  { codigo: 'ph', titulo: 'pH', dec: 2 },
  { codigo: 'azucar', titulo: 'Azúc.', dec: 1 },
  { codigo: 'so2_libre', titulo: 'SO₂ L', dec: 0 },
];

export default async function Muestras({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; etapa?: string; color?: string; orden?: string; q?: string }> }) {
  const sp = await searchParams;
  const { supabase, interno, operaBodega } = await sesionBodega();
  const [{ data }, { data: pre }] = await Promise.all([
    supabase.from('v_muestras_vino').select('*').order('fecha_recepcion', { ascending: false }).order('numero', { ascending: false }).limit(500),
    interno ? supabase.from('muestras_vino_precios').select('*') : Promise.resolve({ data: [] as Precio[] }),
  ]);
  const precios = new Map(((pre ?? []) as Precio[]).map((p) => [p.muestra_id, p]));
  const todas = (data ?? []) as Muestra[];
  const etapa = sp.etapa ?? 'abiertas';
  const q = (sp.q ?? '').trim().toLowerCase();
  let lista = todas.filter((m) =>
    etapa === 'todas' ? true
    : etapa === 'abiertas' ? ['recibida', 'en_evaluacion', 'aprobada'].includes(m.etapa)
    : etapa === 'pendientes' ? ['recibida', 'en_evaluacion'].includes(m.etapa)
    : m.etapa === etapa,
  );
  if (sp.color) lista = lista.filter((m) => m.color === sp.color);
  if (q) lista = lista.filter((m) => [m.codigo, m.proveedor, m.varietal, m.origen].some((x) => x?.toLowerCase().includes(q)));
  if (sp.orden === 'puntaje') lista = [...lista].sort((a, b) => (b.puntaje ?? -1) - (a.puntaje ?? -1));
  if (sp.orden === 'precio' && interno) lista = [...lista].sort((a, b) => (precios.get(a.id)?.precio_litro ?? Infinity) - (precios.get(b.id)?.precio_litro ?? Infinity));
  const cuenta = (e: string) => todas.filter((m) => (e === 'abiertas' ? ['recibida', 'en_evaluacion', 'aprobada'].includes(m.etapa) : e === 'pendientes' ? ['recibida', 'en_evaluacion'].includes(m.etapa) : m.etapa === e)).length;
  const hoyStr = hoy();

  return (
    <>
      <PageHeader
        titulo="Muestras de vino a granel"
        sub="Ofertas de vino de proveedores: cada muestra se analiza, se cata, la aprueba o rechaza el enólogo y la compra la decide un administrador. Al comprar se compara con el vino que llega."
        acciones={operaBodega || interno ? <BotonLink href="/bodega/muestras/nueva">Nueva muestra</BotonLink> : undefined}
      />
      <Aviso sp={sp} />
      <form className="mb-3 flex flex-wrap items-end gap-2 text-sm">
        <select name="etapa" defaultValue={etapa} className="input">
          <option value="abiertas">Abiertas ({cuenta('abiertas')})</option>
          <option value="pendientes">Sin evaluar ({cuenta('pendientes')})</option>
          {ETAPAS_MUESTRA.map((e) => <option key={e} value={e}>{et(e)} ({cuenta(e)})</option>)}
          <option value="todas">Todas ({todas.length})</option>
        </select>
        <select name="color" defaultValue={sp.color ?? ''} className="input">
          <option value="">Todos los colores</option>
          {COLORES_VINO.map((c) => <option key={c} value={c}>{et(c)}</option>)}
        </select>
        <select name="orden" defaultValue={sp.orden ?? ''} className="input">
          <option value="">Más recientes</option>
          <option value="puntaje">Mejor puntaje</option>
          {interno && <option value="precio">Menor precio</option>}
        </select>
        <input name="q" defaultValue={sp.q ?? ''} placeholder="Proveedor, varietal, código…" className="input" />
        <button className="btn-sec">Filtrar</button>
      </form>
      <Card>
        {!lista.length ? (
          <Vacio>No hay muestras con ese filtro.</Vacio>
        ) : (
          <Tabla>
            <thead>
              <tr>
                <th>Muestra</th><th>Proveedor</th><th>Vino</th><th className="text-right">Ofrecido</th>
                {CLAVE.map((c) => <th key={c.codigo} className="text-right">{c.titulo}</th>)}
                <th className="text-right">Cata</th><th>Calif.</th>
                {interno && <th className="text-right">Precio</th>}
                <th>Vence</th><th>Estado</th>
              </tr>
            </thead>
            <tbody>
              {lista.map((m) => {
                const vencida = m.oferta_vence && m.oferta_vence < hoyStr && ['recibida', 'en_evaluacion', 'aprobada'].includes(m.etapa);
                return (
                  <tr key={m.id}>
                    <td className="whitespace-nowrap"><Link href={`/bodega/muestras/${m.id}`} className="link font-medium">{m.codigo}</Link><div className="text-xs text-neutral-500">{fecha(m.fecha_recepcion)}</div></td>
                    <td>{m.proveedor ?? '—'}</td>
                    <td>{vino({ ...m, color: m.color ? et(m.color) : null })}{m.origen && <div className="text-xs text-neutral-500">{m.origen}</div>}</td>
                    <td className="whitespace-nowrap text-right tabular-nums">{litros(m.litros_ofrecidos)}</td>
                    {CLAVE.map((c) => (
                      <td key={c.codigo} className={`whitespace-nowrap text-right tabular-nums ${m.alertas[c.codigo] ? 'font-semibold text-red-700' : ''}`}>
                        {m.valores[c.codigo] != null ? `${valorAnalisis(m.valores[c.codigo], c.dec)}${flecha(m.alertas[c.codigo])}` : '—'}
                      </td>
                    ))}
                    <td className="whitespace-nowrap text-right tabular-nums">
                      {m.puntaje != null ? numero(m.puntaje) : '—'}
                      {m.defectos.length > 0 && <div className="text-xs text-red-700">{m.defectos.map(et).join(', ')}</div>}
                    </td>
                    <td className="text-center font-semibold">{m.calificacion ?? '—'}</td>
                    {interno && <td className="whitespace-nowrap text-right tabular-nums">{precioTexto(precios.get(m.id))}</td>}
                    <td className={`whitespace-nowrap ${vencida ? 'text-red-700' : ''}`}>{m.oferta_vence ? fecha(m.oferta_vence) : '—'}</td>
                    <td><Badge estado={m.etapa}>{et(m.etapa)}</Badge></td>
                  </tr>
                );
              })}
            </tbody>
          </Tabla>
        )}
      </Card>
    </>
  );
}
