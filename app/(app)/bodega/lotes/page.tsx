import Link from 'next/link';
import { sesionBodega } from '@/lib/auth';
import { ESTADOS_LOTE, et, fecha, litros, REGIMENES } from '@/lib/format';
import { Aviso, Badge, BotonLink, Campo, Card, Filtros, PageHeader, Stat, Tabla, Vacio } from '@/components/ui';
import { ExportarCSV } from '@/components/client';
import { colorVino } from '@/components/bodega';

type Sp = { ok?: string; error?: string; estado?: string; regimen?: string; q?: string; ver?: string };

export default async function Lotes({ searchParams }: { searchParams: Promise<Sp> }) {
  const sp = await searchParams;
  const { supabase, operaBodega } = await sesionBodega();
  let c = supabase.from('v_lotes').select('*').order('created_at', { ascending: false }).limit(500);
  if (sp.estado) c = c.eq('estado', sp.estado);
  if (sp.regimen) c = c.eq('regimen', sp.regimen);
  if (sp.ver !== 'todos') c = c.gt('litros', 0);
  const { data } = await c;
  const q = (sp.q ?? '').trim().toLowerCase();
  const filas = (data ?? []).filter(
    (l) => !q || [l.codigo, l.nombre, l.composicion, l.propietario, l.vasijas_codigos].some((x) => (x ?? '').toLowerCase().includes(q)),
  );
  const total = filas.reduce((s, l) => s + Number(l.litros), 0);
  const terceros = filas.filter((l) => l.regimen === 'terceros').reduce((s, l) => s + Number(l.litros), 0);

  return (
    <>
      <PageHeader
        titulo="Lotes de vino"
        sub="Cada lote es un vino identificable: su composición, su dueño, dónde está y de dónde viene"
        acciones={
          <>
            {operaBodega && <BotonLink href="/bodega/movimientos/nuevo?tipo=ingreso">Ingresar vino</BotonLink>}
            <ExportarCSV nombre="lotes-vino" filas={filas.map((l) => ({ Codigo: l.codigo, Nombre: l.nombre ?? '', Composicion: l.composicion ?? '', Estado: et(l.estado), Regimen: et(l.regimen), Dueno: l.propietario, Litros: l.litros, Vasijas: l.vasijas_codigos ?? '' }))} />
          </>
        }
      />
      <Aviso sp={sp} />
      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Lotes" valor={filas.length} />
        <Stat label="Litros" valor={litros(total)} />
        <Stat label="Propio" valor={litros(total - terceros)} />
        <Stat label="De terceros" valor={litros(terceros)} />
      </div>

      <Filtros>
        <Campo label="Buscar"><input name="q" defaultValue={sp.q} className="input" placeholder="Código, varietal, dueño, vasija" /></Campo>
        <Campo label="Estado">
          <select name="estado" defaultValue={sp.estado ?? ''} className="input"><option value="">Todos</option>{ESTADOS_LOTE.map((e) => <option key={e} value={e}>{et(e)}</option>)}</select>
        </Campo>
        <Campo label="Régimen">
          <select name="regimen" defaultValue={sp.regimen ?? ''} className="input"><option value="">Todos</option>{REGIMENES.map((e) => <option key={e} value={e}>{et(e)}</option>)}</select>
        </Campo>
        <Campo label="Mostrar">
          <select name="ver" defaultValue={sp.ver ?? ''} className="input"><option value="">Con vino</option><option value="todos">Todos (también vacíos)</option></select>
        </Campo>
        <button className="btn-sec">Filtrar</button>
      </Filtros>

      <Card>
        {!filas.length ? (
          <Vacio>No hay lotes con ese filtro.</Vacio>
        ) : (
          <Tabla>
            <thead><tr><th>Lote</th><th>Composición</th><th>Tipo</th><th>Dueño</th><th>Estado</th><th className="text-right">Litros</th><th>Vasijas</th><th>Alta</th></tr></thead>
            <tbody>
              {filas.map((l) => (
                <tr key={l.id}>
                  <td>
                    <span className="mr-2 inline-block h-2.5 w-2.5 rounded-full align-middle" style={{ background: colorVino(l.color) }} />
                    <Link href={`/bodega/lotes/${l.id}`} className="link font-medium">{l.codigo}</Link>
                    {l.nombre && <span className="text-neutral-500"> · {l.nombre}</span>}
                  </td>
                  <td className="max-w-xs truncate text-neutral-600" title={l.composicion ?? ''}>{l.composicion ?? '—'}</td>
                  <td>{et(l.tipo)}</td>
                  <td>{l.regimen === 'terceros' ? <Badge tono="azul">{l.propietario}</Badge> : et(l.regimen)}</td>
                  <td>{et(l.estado)}</td>
                  <td className="text-right tabular-nums">{Number(l.litros) ? litros(l.litros) : <span className="text-neutral-400">Vacío</span>}</td>
                  <td className="text-neutral-600">{l.vasijas_codigos ?? '—'}</td>
                  <td className="text-neutral-500">{fecha(l.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </Tabla>
        )}
      </Card>
    </>
  );
}
