import { sesionCliente } from '@/lib/auth';
import { fecha, hoy } from '@/lib/format';
import { beneficio, type PromoCliente } from '@/lib/portal';
import { Vacio } from '@/components/ui';
import { Encabezado, Panel } from '@/components/svi/pagina';
import { tonoDeColor } from '@/components/svi/tonos';
import { Insignia } from '@/components/svi/insignias';

export default async function Promociones() {
  const { supabase, cliente } = await sesionCliente();
  const { data } = await supabase.rpc('promos_cliente');
  const P = (data ?? []) as PromoCliente[];
  const h = hoy();

  return (
    <>
      <Encabezado sobre="Portal de clientes" titulo="Promociones" bajada={`Beneficios de la bodega para los clientes de ${cliente.distribuidor}. Se aplican cuando le comprás a tu distribuidor.`} />
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {P.map((p) => (
          <Panel key={p.campana_id}>
            <div className="flex items-start justify-between gap-3">
              <div className="text-base font-semibold">{p.nombre}</div>
              <Insignia tono={tonoDeColor(p.desde <= h ? 'verde' : 'azul')}>{p.desde <= h ? 'Vigente' : 'Próximamente'}</Insignia>
            </div>
            <div className="mt-2 text-2xl font-semibold text-primary">{beneficio(p)}</div>
            {p.descripcion && <p className="mt-2 text-sm text-muted-foreground">{p.descripcion}</p>}
            <dl className="mt-3 space-y-1 text-sm">
              <div><dt className="inline text-muted-foreground">Productos: </dt><dd className="inline">{p.productos ?? 'Todos'}</dd></div>
              {p.minimo_unidades > 0 && <div><dt className="inline text-muted-foreground">Mínimo: </dt><dd className="inline">{p.minimo_unidades} unidades por producto</dd></div>}
              <div><dt className="inline text-muted-foreground">Vigencia: </dt><dd className="inline">{fecha(p.desde)} al {fecha(p.hasta)}</dd></div>
            </dl>
          </Panel>
        ))}
      </div>
      {!P.length && <Panel><Vacio>No hay promociones vigentes por ahora.</Vacio></Panel>}
    </>
  );
}
