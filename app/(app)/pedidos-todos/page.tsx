import Link from 'next/link';
import { Plus } from 'lucide-react';
import { sesion } from '@/lib/auth';
import { et, fecha, pesos } from '@/lib/format';
import { totalPedido, type PedidoCliente } from '@/lib/portal';
import { Aparecer, Encabezado, Vacio } from '@/components/svi/pagina';
import { Insignia } from '@/components/svi/insignias';
import type { Tono } from '@/components/svi/tonos';
import { BarraLista, Chip, FilaTarjeta, ListaAdaptable, armarUrl } from '@/components/svi/lista';
import { seguimientoCliente, seguimientoDistribuidor } from '@/lib/seguimiento';
import { fechaHora } from '@/lib/portal';
import { TarjetaPedido, type Fila } from './tarjeta';

// Todos los pedidos en un solo lugar: los de distribuidores a la bodega (v_pedidos) y los de clientes del portal
// (pedidos_cliente), en cualquier estado. Solo lectura: cada fila abre su pedido, donde siguen las acciones.
type Sp = { q?: string; origen?: string; s?: string; toca?: string; d?: string; desde?: string; hasta?: string; vista?: string };

const TONO: Record<string, Tono> = {
  solicitado: 'alerta', borrador: 'neutro', enviado: 'alerta', derivado: 'info', confirmado: 'info',
  entregado: 'ok', anulado: 'neutro', rechazado: 'peligro', cancelado: 'neutro',
};
const SITUACIONES = [
  { id: 'abierto', texto: 'Abiertos' },
  { id: 'entregado', texto: 'Entregados' },
  { id: 'cerrado', texto: 'Anulados, rechazados y cancelados' },
] as const;
// Qué le toca hacer a quien mira (los permisos reales los controla la base en cada pedido).
function tocaDistribuidor(p: { estado: string; modalidad: string; sin_stock: boolean; estado_stock: string | null; nro_factura: string | null }, interno: boolean) {
  if (['anulado', 'borrador'].includes(p.estado)) return null;
  if (interno) {
    if (p.sin_stock && p.estado_stock === 'pendiente') return 'Responder si se puede tener para la fecha pedida.';
    if (p.sin_stock && p.estado_stock === 'propuesta') return null;
    if (p.estado === 'solicitado') return 'Confirmarlo.';
    if (p.estado === 'confirmado') return 'Entregarlo.';
    if (p.estado === 'entregado' && p.modalidad === 'firme' && !p.nro_factura) return 'Facturarlo.';
    return null;
  }
  return p.sin_stock && p.estado_stock === 'propuesta' ? 'La bodega te propuso otra fecha: aceptala o desistí.' : null;
}
function tocaCliente(p: { estado: string; directo?: boolean }, interno: boolean) {
  if (interno) {
    if (p.estado === 'enviado') return 'Revisarlo y derivarlo (a un distribuidor o venta directa).';
    if (p.directo && p.estado === 'derivado') return 'Confirmar la venta directa.';
    return null;
  }
  if (p.directo) return null;
  if (p.estado === 'derivado') return 'Confirmar el precio final y la entrega a tu cliente.';
  if (p.estado === 'confirmado') return 'Entregárselo a tu cliente.';
  return null;
}
const situacionDe = (estado: string): Fila['situacion'] =>
  estado === 'entregado' ? 'entregado' : ['anulado', 'rechazado', 'cancelado'].includes(estado) ? 'cerrado' : 'abierto';

type PC = PedidoCliente & { clientes: { razon_social: string } | null; distribuidores: { razon_social: string } | null };

export default async function TodosLosPedidos({ searchParams }: { searchParams: Promise<Sp> }) {
  const sp = await searchParams;
  const { supabase, interno, esDirecto } = await sesion();

  let qd = supabase.from('v_pedidos').select('id,numero,fecha,created_at,fecha_entrega,distribuidor,distribuidor_id,modalidad,estado,unidades,total,nro_factura,sin_stock,estado_stock').order('numero', { ascending: false }).limit(1000);
  let qc = supabase.from('pedidos_cliente')
    .select('*, pedido_cliente_items(*), clientes(razon_social), distribuidores!pedidos_cliente_distribuidor_id_fkey(razon_social)')
    .order('numero', { ascending: false }).limit(1000);
  if (sp.d) { qd = qd.eq('distribuidor_id', sp.d); qc = qc.eq('distribuidor_id', sp.d); }
  if (sp.desde) { qd = qd.gte('fecha', sp.desde); qc = qc.gte('enviado_en', sp.desde); }
  if (sp.hasta) { qd = qd.lte('fecha', sp.hasta); qc = qc.lt('enviado_en', `${sp.hasta}T23:59:59.999`); }
  const [{ data: ds }, { data: cs }] = await Promise.all([
    sp.origen === 'cliente' ? Promise.resolve({ data: [] }) : qd,
    sp.origen === 'distribuidor' ? Promise.resolve({ data: [] }) : qc,
  ]);

  // clientes de pedidos derivados a otro distribuidor (el distribuidor no lee esa ficha, 0052)
  const pcs = (cs ?? []) as PC[];
  const sinCli = pcs.filter((p) => !p.clientes).map((p) => p.id);
  const { data: extra } = sinCli.length ? await supabase.rpc('clientes_de_pedidos', { p_pedidos: sinCli }) : { data: [] };
  const nombreCli = (p: PC) => p.clientes?.razon_social ?? ((extra ?? []) as { pedido_id: string; razon_social: string }[]).find((x) => x.pedido_id === p.id)?.razon_social ?? 'Cliente';

  const todas: Fila[] = [
    ...((ds ?? []) as { id: string; numero: number; fecha: string; distribuidor: string; distribuidor_id: string; modalidad: string; estado: string; unidades: number; total: number; nro_factura: string | null; sin_stock: boolean; created_at: string; fecha_entrega: string | null; estado_stock: string | null }[]).map((p) => ({
      key: `d:${p.id}`, href: `/pedidos/${p.id}`, origen: 'distribuidor' as const, numero: p.numero, fecha: p.fecha,
      quien: p.distribuidor, distribuidor: p.distribuidor, distribuidor_id: p.distribuidor_id, estado: p.estado, situacion: situacionDe(p.estado),
      detalle: [et(p.modalidad), p.sin_stock ? 'sin stock' : '', p.nro_factura ? `Fact. ${p.nro_factura}` : ''].filter(Boolean).join(' · '),
      unidades: Number(p.unidades ?? 0), importe: Number(p.total ?? 0), sugerido: false,
      seg: seguimientoDistribuidor(p), productos: '', para: null, hora: fechaHora(p.created_at), toca: tocaDistribuidor(p, interno),
    })),
    ...pcs.map((p) => {
      const t = totalPedido(p.pedido_cliente_items);
      return {
        key: `c:${p.id}`, href: `/pedidos-clientes/${p.id}`, origen: 'cliente' as const, numero: p.numero, fecha: p.enviado_en.slice(0, 10),
        quien: nombreCli(p), distribuidor: p.directo ? 'Descomunal (venta directa)' : p.distribuidores?.razon_social ?? '', distribuidor_id: p.distribuidor_id, estado: p.estado, situacion: situacionDe(p.estado),
        detalle: p.pedido_origen_id ? 'Portal · resto de otro pedido' : 'Portal de clientes', unidades: t.unidades, importe: t.importe, sugerido: !p.confirmado_en,
        seg: seguimientoCliente(p, p.directo ? 'Descomunal' : p.distribuidores?.razon_social), hora: fechaHora(p.enviado_en), para: p.fecha_deseada, toca: tocaCliente(p, interno),
        productos: [...(p.pedido_cliente_items ?? [])].sort((a, b) => a.producto.localeCompare(b.producto)).map((i) => `${i.cantidad} × ${i.producto}`).join(' · '),
      };
    }),
  ].sort((a, b) => b.fecha.localeCompare(a.fecha) || b.numero - a.numero);

  const texto = (sp.q ?? '').trim().toLowerCase();
  const porTexto = (f: Fila) => !texto || (/^#?\d+$/.test(texto) ? f.numero === Number(texto.replace('#', '')) : `${f.quien} ${f.distribuidor}`.toLowerCase().includes(texto));
  const base = { q: sp.q, origen: sp.origen, s: sp.s, toca: sp.toca, d: sp.d, desde: sp.desde, hasta: sp.hasta, vista: sp.vista };
  const tabla = sp.vista === 'tabla';
  const url = armarUrl('/pedidos-todos', base);
  const visibles = todas.filter(porTexto);
  const meTocan = visibles.filter((f) => f.toca);
  const filas = visibles.filter((f) => (!sp.s || f.situacion === sp.s) && (!sp.toca || f.toca));
  const distribuidores = [...new Map(todas.map((f) => [f.distribuidor_id, f.distribuidor])).entries()].filter(([, n]) => n).sort((a, b) => a[1].localeCompare(b[1]));
  const nombreD = sp.d ? distribuidores.find(([id]) => id === sp.d)?.[1] : null;
  const sumaImporte = filas.reduce((s, f) => s + f.importe, 0);

  return (
    <div className="font-svi">
      <Encabezado sobre={interno ? 'Red de Distribuidores' : 'Mi cuenta'} titulo={interno ? 'Pedidos' : 'Mis pedidos'}
        bajada={interno ? 'Pedidos de los distribuidores a la bodega y de los clientes del portal, de principio a fin' : 'Tus pedidos a la bodega y los de tus clientes, de principio a fin'}
        acciones={<Link href="/pedidos/tienda" className="btn gap-2"><Plus className="h-4 w-4" aria-hidden /> Hacer un pedido</Link>} />

      {!!meTocan.length && !sp.toca && (
        <Aparecer><section className="mb-5 rounded-xl border border-l-4 border-border border-l-warning bg-card p-4 shadow-soft" aria-labelledby="te-toca">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="te-toca" className="text-sm font-semibold">Te toca a vos <span className="font-normal text-muted-foreground">· {meTocan.length}</span></h2>
            <Link href={url({ toca: '1', s: undefined })} className="text-sm font-medium text-primary hover:underline">Ver solo estos</Link>
          </div>
          <ul className="mt-2 divide-y divide-border">
            {meTocan.slice(0, 5).map((f) => (
              <li key={f.key}><Link href={f.href} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 py-2 text-sm hover:text-primary">
                <span><b>{f.origen === 'cliente' ? 'Cliente' : 'Dist.'} #{f.numero}</b> · {f.quien}</span>
                <span className="text-muted-foreground">{f.toca}</span>
              </Link></li>
            ))}
          </ul>
          {meTocan.length > 5 && <p className="mt-1 text-xs text-muted-foreground">y {meTocan.length - 5} más.</p>}
        </section></Aparecer>
      )}

      <BarraLista ruta="/pedidos-todos" params={base} q={sp.q} placeholder="Buscá por número, distribuidor o cliente…"
        total={`${filas.length} ${filas.length === 1 ? 'pedido' : 'pedidos'} · ${pesos(sumaImporte)}`}
        chips={<>
          <Chip href={url({ origen: sp.origen === 'distribuidor' ? undefined : 'distribuidor' })} activo={sp.origen === 'distribuidor'}>De distribuidores</Chip>
          <Chip href={url({ origen: sp.origen === 'cliente' ? undefined : 'cliente' })} activo={sp.origen === 'cliente'}>De clientes</Chip>
          {SITUACIONES.map((s) => (
            <Chip key={s.id} href={url({ s: sp.s === s.id ? undefined : s.id })} activo={sp.s === s.id}>
              {s.texto} <span className="ml-1 tabular-nums">{visibles.filter((f) => f.situacion === s.id).length}</span>
            </Chip>
          ))}
          <Chip href={url({ toca: sp.toca ? undefined : '1' })} activo={!!sp.toca}>Te toca a vos <span className="ml-1 tabular-nums">{meTocan.length}</span></Chip>
          {nombreD && <Chip href={url({ d: undefined })} activo>{nombreD}</Chip>}
        </>}
        acciones={<Link href={url({ vista: tabla ? undefined : 'tabla' })} className="btn-sec">{tabla ? 'Ver con seguimiento' : 'Ver en tabla'}</Link>} />

      <form action="/pedidos-todos" className="mb-4 flex flex-wrap items-end gap-2 text-sm">
        {Object.entries(base).filter(([k, v]) => v && !['d', 'desde', 'hasta'].includes(k)).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
        {interno && (
          <label className="min-w-0 flex-1 basis-48"><span className="mb-1 block text-xs text-muted-foreground">Distribuidor</span>
            <select name="d" defaultValue={sp.d ?? ''} className="input w-full">
              <option value="">Todos</option>
              {distribuidores.map(([id, n]) => <option key={id} value={id}>{n}</option>)}
            </select>
          </label>
        )}
        <label><span className="mb-1 block text-xs text-muted-foreground">Desde</span><input type="date" name="desde" defaultValue={sp.desde} className="input" /></label>
        <label><span className="mb-1 block text-xs text-muted-foreground">Hasta</span><input type="date" name="hasta" defaultValue={sp.hasta} className="input" /></label>
        <button className="btn-sec">Aplicar</button>
      </form>

      {!tabla && (filas.length ? (
        <div className="grid gap-4 lg:grid-cols-2">
          {filas.map((f, i) => <Aparecer key={f.key} orden={Math.min(i, 6)}><TarjetaPedido f={f} interno={interno} /></Aparecer>)}
        </div>
      ) : <Vacio titulo={sp.toca ? 'No tenés nada pendiente' : 'No hay pedidos con estos criterios'} texto={sp.toca ? 'Cuando un pedido necesite algo de vos, aparece acá.' : 'Probá con otros filtros o tocá Limpiar.'} />)}

      <p className="mt-8 border-t border-border pt-5 text-xs text-muted-foreground">
        Listas con más detalle: <Link className="font-medium text-primary hover:underline" href="/pedidos">{interno ? 'pedidos a la bodega (etapas y facturación)' : 'mis pedidos a la bodega'}</Link>
        {!esDirecto && <> · <Link className="font-medium text-primary hover:underline" href="/pedidos-clientes">pedidos de clientes</Link></>}.
      </p>

      {tabla && <Aparecer>
        <ListaAdaptable
          vacio={!filas.length ? <Vacio titulo="No hay pedidos con estos criterios" texto="Probá con otros filtros o tocá Limpiar." /> : undefined}
          tabla={
            <table className="w-full text-sm">
              <thead><tr className="border-b border-border text-left text-[11px] uppercase tracking-[0.1em] text-muted-foreground">
                <th className="px-4 py-3 font-medium">Pedido</th><th className="px-4 py-3 font-medium">Fecha</th><th className="px-4 py-3 font-medium">Origen</th>
                <th className="px-4 py-3 font-medium">Quién pide</th>{interno && <th className="px-4 py-3 font-medium">Distribuidor</th>}
                <th className="px-4 py-3 font-medium">Estado</th><th className="px-4 py-3 text-right font-medium">Unidades</th><th className="px-4 py-3 text-right font-medium">Importe</th>
              </tr></thead>
              <tbody className="divide-y divide-border">
                {filas.map((f) => (
                  <tr key={f.key} className="transition hover:bg-accent/40">
                    <td className="px-4 py-2.5"><Link href={f.href} className="font-semibold text-primary hover:underline">{f.origen === 'cliente' ? 'Cliente' : 'Dist.'} #{f.numero}</Link></td>
                    <td className="px-4 py-2.5 tabular-nums">{fecha(f.fecha)}</td>
                    <td className="px-4 py-2.5"><Insignia tono={f.origen === 'cliente' ? 'oro' : 'vino'}>{f.origen === 'cliente' ? 'Cliente' : 'Distribuidor'}</Insignia><span className="block text-xs text-muted-foreground">{f.detalle}</span></td>
                    <td className="px-4 py-2.5">{f.quien}</td>
                    {interno && <td className="px-4 py-2.5">{f.origen === 'cliente' ? f.distribuidor : '—'}</td>}
                    <td className="px-4 py-2.5"><Insignia tono={TONO[f.estado] ?? 'neutro'} punto>{et(f.estado)}</Insignia></td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{f.unidades}</td>
                    <td className="px-4 py-2.5 text-right font-medium tabular-nums">{pesos(f.importe)}{f.sugerido && <span className="block text-xs font-normal text-muted-foreground">sugerido</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          }
          tarjetas={filas.map((f) => (
            <li key={f.key}><FilaTarjeta href={f.href}
              titulo={`${f.origen === 'cliente' ? 'Cliente' : 'Dist.'} #${f.numero} · ${f.quien}`}
              detalle={`${fecha(f.fecha)} · ${f.origen === 'cliente' ? `para ${f.distribuidor}` : f.detalle}`}
              estado={<Insignia tono={TONO[f.estado] ?? 'neutro'} punto>{et(f.estado)}</Insignia>}
              cifra={pesos(f.importe)} subcifra={`${f.unidades} u.`} /></li>
          ))}
        />
      </Aparecer>}
    </div>
  );
}
