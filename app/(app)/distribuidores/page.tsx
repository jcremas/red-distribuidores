import Link from 'next/link';
import { Plus } from 'lucide-react';
import { sesionInterna } from '@/lib/auth';
import { cartera } from '@/lib/cartera';
import { fecha, pesos } from '@/lib/format';
import { Aviso } from '@/components/ui';
import { BOTON, Encabezado, Vacio } from '@/components/svi/pagina';
import { Insignia } from '@/components/svi/insignias';
import { Dato, Hoja, NumeroGrande } from '@/components/svi/hoja';
import { BarraLista, Chip, FilaTarjeta, ListaAdaptable, SelectorVista, armarUrl } from '@/components/svi/lista';
import { FormDistribuidor } from './FormDistribuidor';

// Distribuidores (estilo Administración): tarjetas con saldo y vencido, chips con conteos,
// ficha lateral (?ver=) y alta en panel (?nuevo=1). La ficha completa y la edición siguen en /distribuidores/[id].
type Sp = { ok?: string; error?: string; v?: string; q?: string; f?: string; ver?: string; nuevo?: string; vista?: string };
type D = {
  id: string; razon_social: string; cuit: string | null; tipo: string; zona: string | null; localidad: string | null; contacto: string | null;
  telefono: string | null; email: string | null; dias_pago: number; limite_credito: number; activo: boolean; listas_precio: { nombre: string } | null;
};
type S = { distribuidor_id: string; saldo: number; vencido: number; ultimo_pago: string | null; pagos_por_confirmar: number; credito_disponible: number | null };

const FILTROS: { id: string; texto: string; f: (d: D, s?: S) => boolean }[] = [
  { id: 'activos', texto: 'Activos', f: (d) => d.activo },
  { id: 'vencido', texto: 'Con deuda vencida', f: (d, s) => Number(s?.vencido) > 0 },
  { id: 'directos', texto: 'Revendedores directos', f: (d) => d.tipo === 'revendedor_directo' },
  { id: 'sin_lista', texto: 'Sin lista', f: (d) => !d.listas_precio },
  { id: 'inactivos', texto: 'Inactivos', f: (d) => !d.activo },
];

export default async function Distribuidores({ searchParams }: { searchParams: Promise<Sp> }) {
  const sp = await searchParams;
  const { supabase, user } = await sesionInterna();
  const [c, { data: todos }, { data: saldos }, { data: listas }, { data: vendedores }] = await Promise.all([
    cartera(supabase, sp.v, user.id),
    supabase.from('distribuidores').select('*, listas_precio(nombre)').order('razon_social'),
    supabase.from('v_saldos').select('distribuidor_id,saldo,vencido,ultimo_pago,pagos_por_confirmar,credito_disponible'),
    supabase.from('listas_precio').select('id,nombre').eq('activa', true).order('nombre'),
    supabase.from('perfiles').select('id,nombre').in('rol', ['admin', 'vendedor']).order('nombre'),
  ]);
  const saldo = new Map(((saldos ?? []) as S[]).map((s) => [s.distribuidor_id, s]));
  const texto = (sp.q ?? '').trim().toLowerCase();
  const enCartera = ((todos ?? []) as D[]).filter((d) => !c.ids || c.ids.includes(d.id))
    .filter((d) => !texto || [d.razon_social, d.cuit, d.zona, d.localidad, d.contacto].some((x) => x?.toLowerCase().includes(texto)));
  const filtro = FILTROS.find((x) => x.id === sp.f) ?? FILTROS[0];
  const ds = enCartera.filter((d) => filtro.f(d, saldo.get(d.id)));
  const base = { v: sp.v, q: sp.q, f: sp.f, ver: sp.ver, vista: sp.vista };
  const lista = sp.vista === 'lista';
  const url = armarUrl('/distribuidores', base);
  const mia = c.vendedores.some((x) => x.id === c.yo);
  const vencidoTotal = ds.reduce((a, d) => a + Number(saldo.get(d.id)?.vencido ?? 0), 0);

  return (
    <div className="font-svi">
      <Encabezado sobre="Red de Distribuidores" titulo="Distribuidores"
        bajada={`${enCartera.filter((d) => d.tipo !== 'revendedor_directo').length} distribuidores oficiales · ${enCartera.filter((d) => d.tipo === 'revendedor_directo').length} revendedores directos`}
        acciones={<Link href={url({ nuevo: '1', ver: undefined })} scroll={false} className={BOTON.primario}><Plus className="h-4 w-4" aria-hidden /> Nuevo distribuidor</Link>} />
      <Aviso sp={sp} />
      <BarraLista ruta="/distribuidores" params={base} q={sp.q} placeholder="Buscá por nombre, CUIT, zona o contacto…"
        total={<>{ds.length} {ds.length === 1 ? 'distribuidor' : 'distribuidores'}{vencidoTotal > 0 && <> · <span className="text-destructive">{pesos(vencidoTotal)} vencido</span></>}</>}
        acciones={<SelectorVista lista={lista} hrefTarjetas={url({ vista: undefined, ver: undefined })} hrefLista={url({ vista: 'lista', ver: undefined })} />}
        chips={<>
          {FILTROS.map((x) => {
            const n = enCartera.filter((d) => x.f(d, saldo.get(d.id))).length;
            const activo = x.id === filtro.id;
            if (!n && !activo) return null;
            return <Chip key={x.id} href={url({ f: activo || x.id === 'activos' ? undefined : x.id, ver: undefined })} activo={activo && x.id !== 'activos'}>{x.texto} <span className="ml-1 tabular-nums">{n}</span></Chip>;
          })}
          {c.vendedores.length > 0 && (mia
            ? <Chip href={url({ v: c.v === c.yo ? undefined : c.yo, ver: undefined })} activo={c.v === c.yo}>Mi cartera</Chip>
            : c.v ? <Chip href={url({ v: undefined })} activo>Cartera de {c.vendedores.find((x) => x.id === c.v)?.nombre}</Chip> : null)}
        </>} />

      {!ds.length ? <section className="card-soft p-5"><Vacio titulo="No hay distribuidores con estos criterios" texto={!(todos ?? []).length ? 'Cargá el primero con «Nuevo distribuidor».' : 'Probá con otro filtro o tocá Limpiar.'} /></section> : lista ? (
        <ListaAdaptable
          tabla={
            <table className="w-full text-sm">
              <thead><tr className="border-b border-border text-left text-[11px] uppercase tracking-[0.1em] text-muted-foreground">
                <th className="px-4 py-3 font-medium">Distribuidor</th><th className="px-4 py-3 font-medium">Zona</th><th className="px-4 py-3 font-medium">Lista</th>
                <th className="px-4 py-3 text-right font-medium">Plazo</th><th className="px-4 py-3 text-right font-medium">Saldo</th><th className="px-4 py-3 text-right font-medium">Vencido</th><th className="px-4 py-3 font-medium">Último pago</th>
              </tr></thead>
              <tbody className="divide-y divide-border">
                {ds.map((d) => {
                  const s = saldo.get(d.id);
                  const venc = Number(s?.vencido ?? 0);
                  return (
                    <tr key={d.id} className={`transition hover:bg-accent/40 ${sp.ver === d.id ? 'bg-primary/5' : ''} ${!d.activo ? 'opacity-70' : ''}`}>
                      <td className="px-4 py-2.5"><Link href={url({ ver: d.id, nuevo: undefined })} scroll={false} className="font-semibold text-primary hover:underline">{d.razon_social}</Link>
                        <span className="ml-2 inline-flex gap-1 align-middle">{d.tipo === 'revendedor_directo' && <Insignia tono="info">Directo</Insignia>}{!d.activo && <Insignia>Inactivo</Insignia>}</span></td>
                      <td className="px-4 py-2.5 text-muted-foreground">{[d.zona, d.localidad].filter(Boolean).join(' · ') || '—'}</td>
                      <td className="px-4 py-2.5">{d.listas_precio?.nombre ?? <Insignia tono="alerta">Sin lista</Insignia>}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums">{d.dias_pago} días</td>
                      <td className="px-4 py-2.5 text-right font-medium tabular-nums">{pesos(s?.saldo ?? 0)}</td>
                      <td className={`px-4 py-2.5 text-right tabular-nums ${venc > 0 ? 'font-medium text-destructive' : 'text-muted-foreground'}`}>{pesos(venc)}</td>
                      <td className="px-4 py-2.5 tabular-nums">{s?.ultimo_pago ? fecha(s.ultimo_pago) : '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          }
          tarjetas={ds.map((d) => {
            const s = saldo.get(d.id);
            const venc = Number(s?.vencido ?? 0);
            return (
              <li key={d.id}><FilaTarjeta href={url({ ver: d.id, nuevo: undefined })} activa={sp.ver === d.id}
                titulo={d.razon_social} detalle={[d.zona, d.localidad].filter(Boolean).join(' · ') || (d.listas_precio?.nombre ?? 'Sin lista')}
                estado={venc > 0 ? <Insignia tono="peligro" punto>{pesos(venc)} vencido</Insignia> : undefined}
                cifra={pesos(s?.saldo ?? 0)} subcifra="saldo" /></li>
            );
          })} />
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {ds.map((d) => {
            const s = saldo.get(d.id);
            const venc = Number(s?.vencido ?? 0);
            return (
              <li key={d.id}>
                <Link href={url({ ver: d.id, nuevo: undefined })} scroll={false}
                  className={`card-soft flex h-full min-h-[132px] flex-col gap-3 p-4 transition hover:-translate-y-0.5 hover:shadow-lift ${sp.ver === d.id ? 'ring-2 ring-primary/40' : ''} ${!d.activo ? 'opacity-70' : ''}`}>
                  <div className="flex items-start gap-2">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold text-foreground">{d.razon_social}</span>
                      <span className="block truncate text-xs text-muted-foreground">{[d.zona, d.localidad].filter(Boolean).join(' · ') || d.cuit || '—'}</span>
                    </span>
                    {d.tipo === 'revendedor_directo' && <Insignia tono="info">Directo</Insignia>}
                    {!d.activo && <Insignia>Inactivo</Insignia>}
                    {!d.listas_precio && <Insignia tono="alerta">Sin lista</Insignia>}
                  </div>
                  <div className="mt-auto grid grid-cols-2 gap-2">
                    <span><span className="block text-[10px] uppercase tracking-[0.1em] text-muted-foreground">Saldo</span><span className="text-lg font-semibold tabular-nums">{pesos(s?.saldo ?? 0)}</span></span>
                    <span className="text-right"><span className="block text-[10px] uppercase tracking-[0.1em] text-muted-foreground">Vencido</span><span className={`text-lg font-semibold tabular-nums ${venc > 0 ? 'text-destructive' : 'text-muted-foreground'}`}>{pesos(venc)}</span></span>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}

      {sp.ver && (() => {
        const d = ((todos ?? []) as D[]).find((x) => x.id === sp.ver);
        const cerrar = url({ ver: undefined });
        if (!d) return <Hoja cerrar={cerrar} titulo="Distribuidor no encontrado"><p className="text-sm text-muted-foreground">No existe o no tenés acceso.</p></Hoja>;
        const s = saldo.get(d.id);
        return (
          <Hoja cerrar={cerrar} sobre={d.tipo === 'revendedor_directo' ? 'Revendedor directo' : 'Distribuidor'} titulo={d.razon_social}
            bajada={[d.cuit, d.zona, d.localidad].filter(Boolean).join(' · ')}
            insignias={<>{!d.activo && <Insignia>Inactivo</Insignia>}{Number(s?.vencido) > 0 && <Insignia tono="peligro" punto>Deuda vencida</Insignia>}</>}
            pie={<><Link href={`/distribuidores/${d.id}`} className={`${BOTON.primario} flex-1`}>Abrir la ficha</Link><Link href={`/distribuidores/${d.id}#editar`} className={BOTON.borde}>Editar</Link></>}>
            <div className="grid grid-cols-2 gap-4">
              <NumeroGrande etiqueta="Saldo" valor={pesos(s?.saldo ?? 0)} />
              <NumeroGrande etiqueta="Vencido" valor={pesos(s?.vencido ?? 0)} clase={Number(s?.vencido) > 0 ? 'text-destructive' : ''} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Dato etiqueta="Límite de crédito">{pesos(d.limite_credito)}</Dato>
              <Dato etiqueta="Crédito disponible">{s?.credito_disponible != null ? pesos(s.credito_disponible) : '—'}</Dato>
              <Dato etiqueta="Plazo de pago">{d.dias_pago} días</Dato>
              <Dato etiqueta="Lista de precios">{d.listas_precio?.nombre ?? 'Sin lista'}</Dato>
              <Dato etiqueta="Último pago">{s?.ultimo_pago ? fecha(s.ultimo_pago) : '—'}</Dato>
              <Dato etiqueta="Pagos por confirmar">{Number(s?.pagos_por_confirmar) ? pesos(s!.pagos_por_confirmar) : '—'}</Dato>
              <Dato etiqueta="Contacto">{d.contacto ?? '—'}</Dato>
              <Dato etiqueta="Teléfono">{d.telefono ? <a href={`tel:${d.telefono}`} className="text-primary hover:underline">{d.telefono}</a> : '—'}</Dato>
            </div>
            <nav className="flex flex-wrap gap-2" aria-label="Ir a">
              <Link href={`/pedidos-todos?d=${d.id}`} className={BOTON.borde}>Pedidos</Link>
              <Link href={`/cuenta-corriente?d=${d.id}`} className={BOTON.borde}>Cuenta corriente</Link>
              <Link href={`/pedidos/tienda?d=${d.id}`} className={BOTON.borde}>Hacer un pedido</Link>
            </nav>
          </Hoja>
        );
      })()}

      {sp.nuevo && (
        <Hoja cerrar={url({ nuevo: undefined })} sobre="Registrar" titulo="Nuevo distribuidor" bajada="Con lista de precios, plazo y límite de crédito. Después se completa en su ficha." ancho="lg">
          <FormDistribuidor listas={listas ?? []} vendedores={vendedores ?? []} />
        </Hoja>
      )}
    </div>
  );
}
