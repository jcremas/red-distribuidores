import Link from 'next/link';
import { sesionInterna } from '@/lib/auth';
import { cartera } from '@/lib/cartera';
import { FiltroCartera } from '@/components/cartera';
import { pesos } from '@/lib/format';
import { Aviso, Badge, Card, Filtros, PageHeader, Tabla, Vacio } from '@/components/ui';
import { FormDistribuidor } from './FormDistribuidor';

export default async function Distribuidores({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; v?: string }> }) {
  const sp = await searchParams;
  const { supabase, user } = await sesionInterna();
  const [c, { data: todos }, { data: saldos }, { data: listas }, { data: vendedores }] = await Promise.all([
    cartera(supabase, sp.v, user.id),
    supabase.from('distribuidores').select('*, listas_precio(nombre)').order('razon_social'),
    supabase.from('v_saldos').select('distribuidor_id,saldo,vencido'),
    supabase.from('listas_precio').select('id,nombre').eq('activa', true).order('nombre'),
    supabase.from('perfiles').select('id,nombre').in('rol', ['admin', 'vendedor']).order('nombre'),
  ]);
  const ds = todos?.filter((d) => !c.ids || c.ids.includes(d.id));
  const saldo = (id: string) => saldos?.find((s) => s.distribuidor_id === id);

  return (
    <>
      <PageHeader
        titulo="Distribuidores"
        sub={`${ds?.filter((d) => d.tipo !== 'revendedor_directo').length ?? 0} distribuidores oficiales · ${ds?.filter((d) => d.tipo === 'revendedor_directo').length ?? 0} revendedores directos`}
      />
      <Aviso sp={sp} />
      {c.vendedores.length > 0 && (
        <Filtros>
          <FiltroCartera c={c} />
          <button className="btn-sec">Filtrar</button>
        </Filtros>
      )}
      <Card>
        <Tabla>
          <thead>
            <tr>
              <th>Distribuidor</th><th>Zona</th><th>Contacto</th><th>Lista</th><th className="num">Plazo</th>
              <th className="num">Límite</th><th className="num">Saldo</th><th className="num">Vencido</th><th></th>
            </tr>
          </thead>
          <tbody>
            {ds?.map((d) => {
              const s = saldo(d.id);
              return (
                <tr key={d.id}>
                  <td>
                    <Link href={`/distribuidores/${d.id}`} className="link">{d.razon_social}</Link>
                    {d.tipo === 'revendedor_directo' && <> <Badge tono="azul">Revendedor directo</Badge></>}
                    <div className="text-xs text-neutral-400">{d.cuit}</div>
                  </td>
                  <td>{d.zona}<div className="text-xs text-neutral-400">{d.localidad}</div></td>
                  <td>{d.contacto}<div className="text-xs text-neutral-400">{d.telefono}</div></td>
                  <td>{(d.listas_precio as { nombre: string } | null)?.nombre ?? <span className="text-red-600">Sin lista</span>}</td>
                  <td className="num">{d.dias_pago} d</td>
                  <td className="num">{pesos(d.limite_credito)}</td>
                  <td className="num">{pesos(s?.saldo)}</td>
                  <td className={`num ${Number(s?.vencido) > 0 ? 'text-red-700' : ''}`}>{pesos(s?.vencido)}</td>
                  <td className="whitespace-nowrap">
                    {!d.activo && <><Badge tono="gris">Inactivo</Badge> </>}
                    <Link href={`/distribuidores/${d.id}#editar`} className="btn-sec !py-1 text-xs">Editar</Link>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </Tabla>
        {!ds?.length && <Vacio>Cargá tu primer distribuidor abajo.</Vacio>}
      </Card>
      <Card titulo="Nuevo distribuidor" className="mt-6">
        <FormDistribuidor listas={listas ?? []} vendedores={vendedores ?? []} />
      </Card>
    </>
  );
}
