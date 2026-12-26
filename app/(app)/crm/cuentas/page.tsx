import Link from 'next/link';
import { traerTodo } from '@/lib/traer-todo';
import { consultaCuentasCrm } from '@/lib/consultas/crm';
import { sesionInterna } from '@/lib/auth';
import { TIPOS_CUENTA, et, fecha, hoy, pesos } from '@/lib/format';
import { Aviso, Vacio } from '@/components/ui';
import { Enviar, ExportarCSV } from '@/components/client';
import { cuentaDesde } from '../../acciones';
import { responsablesInternos } from '../componentes';
import { FormCuenta } from './FormCuenta';
import { Encabezado, Panel } from '@/components/svi/pagina';
import { Insignia } from '@/components/svi/insignias';
import { TablaApilada } from '@/components/svi/tabla-apilada';
import { FormFiltros } from '@/components/svi/lista';
import { Campo } from '@/components/svi/hoja';

export default async function Cuentas({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; tipo?: string; q?: string; r?: string; inactivas?: string }> }) {
  const sp = await searchParams;
  const { supabase, user } = await sesionInterna();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const q = traerTodo<any>(() => consultaCuentasCrm(supabase, sp)).then((data) => ({ data }));
  const [{ data: cuentas }, responsables, { data: clientes }, { data: distribuidores }, { data: yaVinculadas }] = await Promise.all([
    q,
    responsablesInternos(supabase),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    traerTodo<any>(() => supabase.from('clientes').select('id,razon_social,distribuidores(razon_social)').eq('activo', true).order('razon_social').order('id')).then((data) => ({ data })),
    supabase.from('distribuidores').select('id,razon_social').order('razon_social'),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    traerTodo<any>(() => supabase.from('crm_cuentas').select('cliente_id,distribuidor_id').order('id')).then((data) => ({ data })),
  ]);
  const usados = new Set((yaVinculadas ?? []).flatMap((x) => [x.cliente_id, x.distribuidor_id]).filter(Boolean));
  const hoyStr = hoy();

  return (
    <>
      <Encabezado sobre="Red · Ventas"
        titulo="Cuentas y contactos"
        bajada={<><Link href="/crm" className="link">← CRM</Link> · prospectos de distribuidor, clientes directos y clientes de la red</>}
        acciones={<ExportarCSV nombre="cuentas-crm" exportar={{ clave: 'cuentas-crm', filtros: { tipo: sp.tipo, r: sp.r, inactivas: sp.inactivas, q: sp.q } }} />}
      />
      <Aviso sp={sp} />
      <FormFiltros>
        <Campo etiqueta="Buscar"><input name="q" defaultValue={sp.q ?? ''} className="input" placeholder="Nombre o localidad" /></Campo>
        <Campo etiqueta="Tipo">
          <select name="tipo" defaultValue={sp.tipo ?? ''} className="input">
            <option value="">Todos</option>
            {TIPOS_CUENTA.map((t) => <option key={t} value={t}>{et(t)}</option>)}
          </select>
        </Campo>
        <Campo etiqueta="Responsable">
          <select name="r" defaultValue={sp.r ?? ''} className="input">
            <option value="">Todos</option>
            {responsables.map((r) => <option key={r.id} value={r.id}>{r.nombre}</option>)}
          </select>
        </Campo>
        <label className="mb-2 flex items-center gap-1 text-xs"><input type="checkbox" name="inactivas" value="1" defaultChecked={!!sp.inactivas} /> Incluir inactivas</label>
        <button className="btn-sec">Filtrar</button>
      </FormFiltros>
      <Panel>
        <TablaApilada>
          <thead><tr><th>Cuenta</th><th>Tipo</th><th>Lugar</th><th>Contacto</th><th className="num">Oport. abiertas</th><th>Última actividad</th><th>Próxima tarea</th><th>Responsable</th></tr></thead>
          <tbody>
            {cuentas?.map((c) => (
              <tr key={c.id}>
                <td><Link href={`/crm/cuentas/${c.id}`} className="link">{c.nombre}</Link>{!c.activo && <> <Insignia>Inactiva</Insignia></>}</td>
                <td className="text-xs">{et(c.tipo)}{c.canal && <div className="text-muted-foreground">{et(c.canal)}</div>}</td>
                <td className="text-xs">{[c.localidad, c.provincia].filter(Boolean).join(', ')}</td>
                <td className="text-xs">{c.contacto_principal}{c.contactos > 1 && <span className="text-muted-foreground"> +{c.contactos - 1}</span>}</td>
                <td className="num">{c.oportunidades_abiertas || ''}{c.monto_abierto > 0 && <div className="text-xs text-muted-foreground">{pesos(c.monto_abierto)}</div>}</td>
                <td>{fecha(c.ultima_actividad)}</td>
                <td className={c.proxima_tarea && c.proxima_tarea < hoyStr ? 'text-destructive' : ''}>{fecha(c.proxima_tarea)}</td>
                <td className="text-xs">{c.responsable}</td>
              </tr>
            ))}
          </tbody>
        </TablaApilada>
        {!cuentas?.length && <Vacio>No hay cuentas con ese filtro.</Vacio>}
      </Panel>

      <Panel titulo="Nueva cuenta" className="mt-6"><FormCuenta responsables={responsables} yo={user.id} /></Panel>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Panel titulo="Traer un cliente de la red">
          <form action={cuentaDesde} className="flex flex-wrap items-end gap-2">
            <Campo etiqueta="Cliente de un distribuidor" className="min-w-64 flex-1">
              <select name="cliente_id" required className="input w-full">
                <option value="">Elegí…</option>
                {clientes?.filter((c) => !usados.has(c.id)).map((c) => (
                  // eslint-disable-next-line @typescript-eslint/no-explicit-any
                  <option key={c.id} value={c.id}>{c.razon_social} — {(c.distribuidores as any)?.razon_social}</option>
                ))}
              </select>
            </Campo>
            <Enviar variante="secundario">Crear cuenta</Enviar>
          </form>
          <p className="mt-2 text-xs text-muted-foreground">Copia sus datos y su contacto, y queda vinculada al cliente.</p>
        </Panel>
        <Panel titulo="Traer un distribuidor">
          <form action={cuentaDesde} className="flex flex-wrap items-end gap-2">
            <Campo etiqueta="Distribuidor" className="min-w-64 flex-1">
              <select name="distribuidor_id" required className="input w-full">
                <option value="">Elegí…</option>
                {distribuidores?.filter((d) => !usados.has(d.id)).map((d) => <option key={d.id} value={d.id}>{d.razon_social}</option>)}
              </select>
            </Campo>
            <Enviar variante="secundario">Crear cuenta</Enviar>
          </form>
          <p className="mt-2 text-xs text-muted-foreground">Para llevar contactos y oportunidades con un distribuidor oficial (ampliar zona, nuevos productos…).</p>
        </Panel>
      </div>
    </>
  );
}
