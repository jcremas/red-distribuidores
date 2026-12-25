import Link from 'next/link';
import { Plus } from 'lucide-react';
import { sesion } from '@/lib/auth';
import { cartera } from '@/lib/cartera';
import { et, fecha, nf, pesos } from '@/lib/format';
import { Aviso } from '@/components/ui';
import { Aparecer, BOTON, Encabezado, Vacio } from '@/components/svi/pagina';
import { Insignia } from '@/components/svi/insignias';
import type { Tono } from '@/components/svi/tonos';
import { Dato, Hoja, NumeroGrande } from '@/components/svi/hoja';
import { HojaNuevoPedido } from './form-pedido';
import { BarraLista, Chip, FilaTarjeta, ListaAdaptable, Paginador, armarUrl } from '@/components/svi/lista';
import { POR_PAGINA, numeroPagina, rangoPagina } from '@/lib/paginacion';

// Pedidos (estilo Administración): lista con chips por etapa, búsqueda y ficha lateral (?ver=).
// Las acciones (confirmar, entregar, facturar, responder sin stock) siguen en /pedidos/[id].
type Sp = { ok?: string; error?: string; d?: string; estado?: string; v?: string; q?: string; ver?: string; nuevo?: string; dep?: string; pagina?: string };
type Pedido = {
  id: string; numero: number; fecha: string; distribuidor: string; distribuidor_id: string; modalidad: string; estado: string;
  sin_stock: boolean; estado_stock: string | null; entrega: string | null; fecha_retiro: string | null; fecha_necesidad: string | null;
  fecha_propuesta: string | null; nro_factura: string | null; unidades: number; total: number; notas?: string | null;
};
const TONO: Record<string, Tono> = { solicitado: 'alerta', borrador: 'neutro', confirmado: 'info', entregado: 'ok', anulado: 'neutro' };
const InsigniaPedido = ({ estado }: { estado: string }) => <Insignia tono={TONO[estado] ?? 'neutro'} punto>{et(estado)}</Insignia>;

// Cada etapa es un filtro de la base: la lista se pagina y los conteos son de todos los pedidos, no de una página.
const ABIERTOS = ['solicitado', 'borrador', 'confirmado'];
const ETAPAS: { id: string; texto: string }[] = [
  { id: 'todos', texto: 'Todos' },
  { id: 'abiertos', texto: 'Abiertos' },
  { id: 'solicitado', texto: 'Por confirmar' },
  { id: 'confirmado', texto: 'Confirmados' },
  { id: 'sin_factura', texto: 'Sin facturar' },
  { id: 'sin_stock', texto: 'Sin stock' },
  { id: 'entregado', texto: 'Entregados' },
  { id: 'anulado', texto: 'Anulados' },
];
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function enEtapa<Q extends { in: any; eq: any; is: any }>(q: Q, id: string): Q {
  switch (id) {
    case 'abiertos': return q.in('estado', ABIERTOS);
    case 'solicitado': case 'confirmado': case 'entregado': case 'anulado': return q.eq('estado', id);
    case 'sin_factura': return q.eq('modalidad', 'firme').in('estado', ['confirmado', 'entregado']).is('nro_factura', null);
    case 'sin_stock': return q.eq('sin_stock', true).in('estado', ABIERTOS);
    default: return q;
  }
}

export default async function Pedidos({ searchParams }: { searchParams: Promise<Sp> }) {
  const sp = await searchParams;
  const { supabase, interno, user } = await sesion();
  const c = interno ? await cartera(supabase, sp.v, user.id) : null;
  const texto = (sp.q ?? '').trim();
  const etapa = ETAPAS.some((e) => e.id === sp.estado) ? sp.estado! : 'todos';
  const pagina = numeroPagina(sp.pagina);
  // Los mismos criterios (distribuidor, cartera, búsqueda) para la lista y para cada conteo.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const filtrar = (q: any) => {
    if (sp.d) q = q.eq('distribuidor_id', sp.d);
    if (c?.ids) q = q.in('distribuidor_id', c.ids);
    if (/^#?\d+$/.test(texto)) q = q.eq('numero', Number(texto.replace('#', '')));
    else if (texto) q = q.ilike('distribuidor', `%${texto.replace(/[%_,()\\]/g, ' ')}%`);
    return q;
  };
  const [desde, hasta] = rangoPagina(pagina);
  const lista = enEtapa(filtrar(supabase.from('v_pedidos').select('*', { count: 'exact' })), etapa)
    .order('numero', { ascending: false }).order('id').range(desde, hasta);
  const conteos = Promise.all(ETAPAS.map((e) => enEtapa(filtrar(supabase.from('v_pedidos').select('id', { count: 'exact', head: true })), e.id)
    .then((r: { count: number | null }) => r.count ?? 0)));
  const [{ data, count, error }, cuentas, { data: aResponder }] = await Promise.all([
    lista,
    conteos,
    supabase.from('v_pedidos').select('id,numero,distribuidor,fecha_necesidad,fecha_propuesta,unidades')
      .eq('sin_stock', true).in('estado', ['solicitado', 'borrador', 'confirmado'])
      .eq('estado_stock', interno ? 'pendiente' : 'propuesta').order('fecha_necesidad'),
  ]);
  // una página que ya no existe (PGRST103) se muestra vacía, con «Anterior»
  if (error && error.code !== 'PGRST103') throw new Error(error.message);
  const filas = (data ?? []) as Pedido[];
  const total = count ?? 0;
  const cuenta = (id: string) => cuentas[ETAPAS.findIndex((e) => e.id === id)];
  const base = { d: sp.d, estado: sp.estado, v: sp.v, q: sp.q, ver: sp.ver, pagina: sp.pagina };
  // cambiar un filtro vuelve a la primera página; abrir una ficha la conserva
  const url = armarUrl('/pedidos', base);
  const filtro = (cambios: Record<string, string | undefined>) => url({ ...cambios, pagina: undefined });
  const nombreD = sp.d ? filas[0]?.distribuidor ?? c?.ds.find((d) => d.id === sp.d)?.razon_social : null;
  const mia = c?.vendedores.some((x) => x.id === c.yo);

  return (
    <div className="font-svi">
      <Encabezado sobre={interno ? 'Red de Distribuidores' : 'Mi cuenta'} titulo={interno ? 'Pedidos a la bodega' : 'Mis pedidos a la bodega'}
        bajada={interno ? 'Lo que le vendés en firme o enviás en consignación a cada distribuidor' : 'Tus pedidos a la bodega'}
        acciones={<><Link href="/pedidos-todos" className={BOTON.borde}>Todos con seguimiento</Link>{interno && <Link href={url({ nuevo: '1', ver: undefined })} scroll={false} className={BOTON.borde}>Carga rápida</Link>}<Link href="/pedidos/tienda" className={BOTON.primario}><Plus className="h-4 w-4" aria-hidden /> Hacer un pedido</Link></>} />
      {!sp.nuevo && <Aviso sp={sp} />}

      {!!aResponder?.length && (
        <Aparecer><section className="mb-5 rounded-xl border border-l-4 border-border border-l-warning bg-card p-4 shadow-soft">
          <h2 className="text-sm font-semibold">{interno ? 'Pedidos sin stock para responder' : 'La bodega te propuso otra fecha'} <span className="font-normal text-muted-foreground">· {aResponder.length}</span></h2>
          <ul className="mt-2 divide-y divide-border">
            {aResponder.map((p) => (
              <li key={p.id}><Link href={`/pedidos/${p.id}`} className="flex min-h-[44px] flex-wrap items-center gap-x-3 py-2 text-sm hover:text-primary">
                <b>#{p.numero}</b>{interno && <span>{p.distribuidor}</span>}<span className="text-muted-foreground">{p.unidades} u. · lo necesita el {fecha(p.fecha_necesidad)}</span>
                {p.fecha_propuesta && <span>propuesta: <b>{fecha(p.fecha_propuesta)}</b></span>}
                <span className="ml-auto text-xs font-medium text-primary">Responder →</span>
              </Link></li>
            ))}
          </ul>
        </section></Aparecer>
      )}

      <BarraLista ruta="/pedidos" params={base} q={sp.q} placeholder={interno ? 'Buscá por número o distribuidor…' : 'Buscá por número…'}
        total={`${nf(total)} ${total === 1 ? 'pedido' : 'pedidos'}`}
        chips={<>
          {ETAPAS.map((e) => {
            const n = cuenta(e.id);
            if (!n && e.id !== 'todos' && e.id !== etapa) return null;
            return <Chip key={e.id} href={filtro({ estado: e.id === 'todos' || e.id === etapa ? undefined : e.id, ver: undefined })} activo={e.id === etapa && e.id !== 'todos'}>{e.texto} <span className="ml-1 tabular-nums">{nf(n)}</span></Chip>;
          })}
          {c && c.vendedores.length > 0 && (mia
            ? <Chip href={filtro({ v: c.v === c.yo ? undefined : c.yo, ver: undefined })} activo={c.v === c.yo}>Mi cartera</Chip>
            : c.v ? <Chip href={filtro({ v: undefined })} activo>Cartera de {c.vendedores.find((x) => x.id === c.v)?.nombre}</Chip> : null)}
          {sp.d && <Chip href={filtro({ d: undefined, ver: undefined })} activo>{nombreD ?? 'Distribuidor'}</Chip>}
        </>} />

      <ListaAdaptable
        vacio={!filas.length ? <Vacio titulo="No hay pedidos con estos criterios" texto={texto || etapa !== 'todos' ? 'Probá con otra etapa o tocá Limpiar.' : undefined} /> : undefined}
        tabla={
          <table className="w-full text-sm">
            <thead><tr className="border-b border-border text-left text-[11px] uppercase tracking-[0.1em] text-muted-foreground">
              <th className="px-4 py-3 font-medium">Pedido</th><th className="px-4 py-3 font-medium">Fecha</th>{interno && <th className="px-4 py-3 font-medium">Distribuidor</th>}
              <th className="px-4 py-3 font-medium">Tipo</th><th className="px-4 py-3 font-medium">Estado</th><th className="px-4 py-3 font-medium">Factura</th>
              <th className="px-4 py-3 text-right font-medium">Unidades</th><th className="px-4 py-3 text-right font-medium">Total</th>
            </tr></thead>
            <tbody className="divide-y divide-border">
              {filas.map((p) => (
                <tr key={p.id} className={`transition hover:bg-accent/40 ${sp.ver === p.id ? 'bg-primary/5' : ''}`}>
                  <td className="px-4 py-2.5"><Link href={url({ ver: p.id })} scroll={false} className="font-semibold text-primary hover:underline">#{p.numero}</Link></td>
                  <td className="px-4 py-2.5 tabular-nums">{fecha(p.fecha)}</td>
                  {interno && <td className="px-4 py-2.5">{p.distribuidor}</td>}
                  <td className="px-4 py-2.5"><span className="flex flex-wrap gap-1"><Insignia tono={p.modalidad === 'firme' ? 'vino' : 'oro'}>{et(p.modalidad)}</Insignia>{p.sin_stock && <Insignia tono="alerta">Sin stock · {et(p.estado_stock)}</Insignia>}</span>
                    {p.entrega === 'retira' && !p.sin_stock && <span className="block text-xs text-muted-foreground">Retira {fecha(p.fecha_retiro)}</span>}</td>
                  <td className="px-4 py-2.5"><InsigniaPedido estado={p.estado} /></td>
                  <td className="px-4 py-2.5 text-xs">{p.nro_factura ?? '—'}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{p.unidades}</td>
                  <td className="px-4 py-2.5 text-right font-medium tabular-nums">{pesos(p.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        }
        tarjetas={filas.map((p) => (
          <li key={p.id}><FilaTarjeta href={url({ ver: p.id })} activa={sp.ver === p.id}
            titulo={`#${p.numero}${interno ? ` · ${p.distribuidor}` : ''}`} detalle={`${fecha(p.fecha)} · ${et(p.modalidad)}${p.nro_factura ? ` · Fact. ${p.nro_factura}` : ''}`}
            estado={<><InsigniaPedido estado={p.estado} />{p.sin_stock && <Insignia tono="alerta">Sin stock</Insignia>}</>}
            cifra={pesos(p.total)} subcifra={`${p.unidades} u.`} /></li>
        ))}
      />
      <Paginador total={total} pagina={pagina} porPagina={POR_PAGINA} href={(n) => url({ pagina: n > 1 ? String(n) : undefined, ver: undefined })} />

      {sp.nuevo && <HojaNuevoPedido sp={sp} cerrar={url({})} />}
      {sp.ver && !sp.nuevo && <FichaPedido id={sp.ver} cerrar={url({ ver: undefined })} interno={interno} />}
    </div>
  );
}

async function FichaPedido({ id, cerrar, interno }: { id: string; cerrar: string; interno: boolean }) {
  const { supabase } = await sesion();
  const [{ data: p }, { data: items }] = await Promise.all([
    supabase.from('v_pedidos').select('*').eq('id', id).maybeSingle(),
    supabase.from('pedido_items').select('id,cantidad,bonificadas,subtotal,productos(sku,nombre)').eq('pedido_id', id),
  ]);
  if (!p) return <Hoja cerrar={cerrar} titulo="Pedido no encontrado"><p className="text-sm text-muted-foreground">El pedido no existe o no tenés acceso.</p></Hoja>;
  const ped = p as Pedido;
  const its = (items ?? []) as unknown as { id: string; cantidad: number; bonificadas: number; subtotal: number; productos: { sku: string; nombre: string } | null }[];
  return (
    <Hoja cerrar={cerrar} sobre={interno ? ped.distribuidor : 'Pedido'} titulo={`Pedido #${ped.numero}`} bajada={`${fecha(ped.fecha)} · ${et(ped.modalidad)}`}
      insignias={<><InsigniaPedido estado={ped.estado} />{ped.sin_stock && <Insignia tono="alerta">Sin stock · {et(ped.estado_stock)}</Insignia>}</>}
      pie={<Link href={`/pedidos/${ped.id}`} className={`${BOTON.primario} flex-1`}>Abrir el pedido para operarlo</Link>}>
      <div className="grid grid-cols-2 gap-4">
        <NumeroGrande etiqueta="Total" valor={pesos(ped.total)} />
        <NumeroGrande etiqueta="Unidades" valor={ped.unidades} unidad="u." />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Dato etiqueta="Factura">{ped.nro_factura ?? 'Sin facturar'}</Dato>
        <Dato etiqueta="Entrega">{ped.entrega === 'retira' ? `Retira el ${fecha(ped.fecha_retiro)}` : ped.entrega === 'envio' ? 'Envío' : '—'}</Dato>
        {ped.sin_stock && <Dato etiqueta="Lo necesita">{fecha(ped.fecha_necesidad)}</Dato>}
        {ped.fecha_propuesta && <Dato etiqueta="Fecha propuesta">{fecha(ped.fecha_propuesta)}</Dato>}
        {interno && <Dato etiqueta="Distribuidor"><Link href={`/distribuidores/${ped.distribuidor_id}`} className="text-primary hover:underline">{ped.distribuidor}</Link></Dato>}
      </div>
      <section>
        <h3 className="mb-2 text-sm font-semibold">Productos <span className="font-normal text-muted-foreground">· {its.length}</span></h3>
        <ul className="divide-y divide-border rounded-xl border border-border">
          {its.map((i) => (
            <li key={i.id} className="flex items-center gap-3 px-3 py-2 text-sm">
              <span className="min-w-0 flex-1"><span className="block truncate">{i.productos?.nombre ?? 'Producto'}</span><span className="block text-xs text-muted-foreground">{i.productos?.sku}{Number(i.bonificadas) ? ` · ${i.bonificadas} sin cargo` : ''}</span></span>
              <span className="tabular-nums">{i.cantidad} u.</span>
              <span className="w-24 text-right tabular-nums">{pesos(i.subtotal)}</span>
            </li>
          ))}
        </ul>
      </section>
      {ped.notas && <Dato etiqueta="Notas">{ped.notas}</Dato>}
    </Hoja>
  );
}
