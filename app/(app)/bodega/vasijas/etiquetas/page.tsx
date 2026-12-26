import Link from 'next/link';
import { sesionBodega } from '@/lib/auth';
import { et, litros } from '@/lib/format';
import { Vacio } from '@/components/ui';
import { qrDataUrl, urlBase } from '@/lib/qr';
import { Imprimir } from '@/components/client';
import { Encabezado, Panel } from '@/components/svi/pagina';

type Sp = { s?: string; e?: string; t?: string };

export default async function Etiquetas({ searchParams }: { searchParams: Promise<Sp> }) {
  const sp = await searchParams;
  const { supabase } = await sesionBodega();
  let consulta = supabase
    .from('v_vasijas')
    .select('id,codigo,tipo,capacidad_l,qr,sector,sector_id,establecimiento,establecimiento_id,sector_orden,orden')
    .eq('activo', true)
    .order('establecimiento').order('sector_orden').order('orden').order('codigo');
  if (sp.s) consulta = consulta.eq('sector_id', sp.s);
  else if (sp.e) consulta = consulta.eq('establecimiento_id', sp.e);
  const [{ data: vs }, { data: secs }] = await Promise.all([
    consulta,
    supabase.from('sectores').select('id,nombre,establecimiento_id,establecimientos(nombre)').eq('activo', true).order('orden'),
  ]);
  const base = await urlBase();
  const tam = sp.t === 'chica' ? 'chica' : 'grande';
  const etiquetas = await Promise.all(
    (vs ?? []).map(async (v) => ({ ...v, img: await qrDataUrl(`${base}/bodega/q/${v.qr}`) })),
  );

  return (
    <>
      <div className="print:hidden">
        <Encabezado sobre="Bodega · Instalaciones"
          titulo="Etiquetas QR de las vasijas"
          bajada={<><Link href="/bodega/vasijas" className="link">← Vasijas</Link> · Imprimilas y pegalas en cada vasija: al escanearlas con el celular se abre la vasija (y, en un inventario, el formulario para medirla).</>}
          acciones={<Imprimir />}
        />
        <Panel className="mb-6">
          <form className="flex flex-wrap items-end gap-3 text-sm">
            <label className="flex flex-col gap-1">
              <span className="text-neutral-600">Sector</span>
              <select name="s" defaultValue={sp.s ?? ''} className="input">
                <option value="">Todas las vasijas</option>
                {(secs ?? []).map((s) => (
                  <option key={s.id} value={s.id}>{(s.establecimientos as unknown as { nombre: string } | null)?.nombre} · {s.nombre}</option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-neutral-600">Tamaño</span>
              <select name="t" defaultValue={tam} className="input">
                <option value="grande">Grande (3 por fila)</option>
                <option value="chica">Chica, para barricas (5 por fila)</option>
              </select>
            </label>
            <button className="btn-sec">Ver</button>
            <span className="text-neutral-500">{etiquetas.length} etiquetas</span>
          </form>
        </Panel>
      </div>

      {!etiquetas.length ? (
        <Vacio>No hay vasijas activas.</Vacio>
      ) : (
        <div className={`grid gap-3 print:gap-2 ${tam === 'chica' ? 'grid-cols-3 sm:grid-cols-5' : 'grid-cols-2 sm:grid-cols-3'}`}>
          {etiquetas.map((v) => (
            <div key={v.id} className="flex break-inside-avoid flex-col items-center rounded-lg border border-neutral-300 bg-white p-3 text-center print:rounded-none">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={v.img} alt={`QR de la vasija ${v.codigo}`} className={tam === 'chica' ? 'h-24 w-24' : 'h-36 w-36'} />
              <div className={`mt-1 font-bold tracking-wide ${tam === 'chica' ? 'text-base' : 'text-2xl'}`}>{v.codigo}</div>
              <div className="text-xs text-neutral-600">{et(v.tipo)} · {litros(v.capacidad_l)}</div>
              {tam === 'grande' && <div className="text-xs text-neutral-500">{v.establecimiento} · {v.sector}</div>}
            </div>
          ))}
        </div>
      )}
    </>
  );
}
