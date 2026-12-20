import Link from 'next/link';
import { sesionBodega } from '@/lib/auth';
import { et, ESTADOS_VASIJA, litros, TIPOS_VASIJA } from '@/lib/format';
import { Aviso, Badge, BotonLink, Card, Filtros, PageHeader, Tabla, Vacio, Campo } from '@/components/ui';
import { ExportarCSV } from '@/components/client';
import { Ocupacion } from '@/components/bodega';
import { FormVasija, type Sector } from './form-vasija';

type Sp = { ok?: string; error?: string; tipo?: string; estado?: string; ver?: string; q?: string };

export default async function Vasijas({ searchParams }: { searchParams: Promise<Sp> }) {
  const sp = await searchParams;
  const { supabase, enologo } = await sesionBodega();
  let consulta = supabase.from('v_vasijas').select('*').order('establecimiento').order('sector_orden').order('orden').order('codigo');
  if (sp.tipo) consulta = consulta.eq('tipo', sp.tipo);
  if (sp.estado) consulta = consulta.eq('estado', sp.estado);
  if (sp.ver !== 'todas') consulta = consulta.eq('activo', true);
  const [{ data: vs }, { data: secs }] = await Promise.all([
    consulta,
    supabase.from('sectores').select('id,nombre,activo,establecimientos(nombre)').eq('activo', true).order('orden'),
  ]);
  const sectores: Sector[] = (secs ?? []).map((s) => ({ id: s.id, nombre: s.nombre, establecimiento: (s.establecimientos as unknown as { nombre: string } | null)?.nombre ?? '' }));
  const q = (sp.q ?? '').trim().toLowerCase();
  const filas = (vs ?? []).filter((v) => !q || v.codigo.toLowerCase().includes(q) || (v.lote_codigo ?? '').toLowerCase().includes(q) || (v.grupo ?? '').toLowerCase().includes(q));

  return (
    <>
      <PageHeader
        titulo="Vasijas"
        sub="Piletas, tanques, barricas y demás recipientes, con lo que tienen adentro"
        acciones={<><BotonLink href="/bodega/vasijas/etiquetas" variante="secundario">Etiquetas QR</BotonLink><ExportarCSV nombre="vasijas" filas={filas.map((v) => ({ Codigo: v.codigo, Establecimiento: v.establecimiento, Sector: v.sector, Tipo: et(v.tipo), Capacidad_L: v.capacidad_l, Litros: v.litros, Ocupacion_pct: v.ocupacion_pct, Lote: v.lote_codigo ?? '', Estado: et(v.estado) }))} /></>}
      />
      <Aviso sp={sp} />

      {enologo && (
        <Card titulo="Nueva vasija" className="mb-6">
          {sectores.length ? (
            <FormVasija sectores={sectores} editable />
          ) : (
            <Vacio>Primero creá un establecimiento y un sector en <Link href="/bodega/establecimientos" className="link">Establecimientos</Link>.</Vacio>
          )}
        </Card>
      )}

      <Filtros>
        <Campo label="Buscar"><input name="q" defaultValue={sp.q} className="input" placeholder="Código, lote o grupo" /></Campo>
        <Campo label="Tipo">
          <select name="tipo" defaultValue={sp.tipo ?? ''} className="input"><option value="">Todos</option>{TIPOS_VASIJA.map((t) => <option key={t} value={t}>{et(t)}</option>)}</select>
        </Campo>
        <Campo label="Estado">
          <select name="estado" defaultValue={sp.estado ?? ''} className="input"><option value="">Todos</option>{ESTADOS_VASIJA.map((t) => <option key={t} value={t}>{et(t)}</option>)}</select>
        </Campo>
        <Campo label="Mostrar">
          <select name="ver" defaultValue={sp.ver ?? ''} className="input"><option value="">Activas</option><option value="todas">Todas (también dadas de baja)</option></select>
        </Campo>
        <button className="btn-sec">Filtrar</button>
      </Filtros>

      <Card>
        {!filas.length ? (
          <Vacio>No hay vasijas con ese filtro.</Vacio>
        ) : (
          <Tabla>
            <thead><tr><th>Código</th><th>Ubicación</th><th>Tipo</th><th className="text-right">Capacidad</th><th className="text-right">Vino</th><th>Ocupación</th><th>Lote</th><th>Estado</th></tr></thead>
            <tbody>
              {filas.map((v) => (
                <tr key={v.id} className={v.activo ? '' : 'opacity-50'}>
                  <td><Link href={`/bodega/vasijas/${v.id}`} className="link font-medium">{v.codigo}</Link></td>
                  <td className="text-neutral-600">{v.establecimiento} · {v.sector}</td>
                  <td>{et(v.tipo)}{v.grupo && <span className="text-xs text-neutral-500"> · {v.grupo}</span>}</td>
                  <td className="text-right tabular-nums">{litros(v.capacidad_l)}</td>
                  <td className="text-right tabular-nums">{Number(v.litros) ? litros(v.litros) : '—'}</td>
                  <td><Ocupacion pct={v.ocupacion_pct} /></td>
                  <td>{v.lote_id ? <Link href={`/bodega/lotes/${v.lote_id}`} className="link">{v.lote_codigo}</Link> : <span className="text-neutral-400">{v.limpia ? 'Vacía, limpia' : 'Vacía'}</span>}</td>
                  <td><Badge tono={v.estado === 'operativa' ? 'verde' : v.estado === 'fuera_servicio' ? 'rojo' : 'ambar'}>{et(v.estado)}</Badge></td>
                </tr>
              ))}
            </tbody>
          </Tabla>
        )}
      </Card>
    </>
  );
}
