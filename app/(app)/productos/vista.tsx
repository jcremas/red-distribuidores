import Link from 'next/link';
import { Plus } from 'lucide-react';
import { Aviso } from '@/components/ui';
import { BOTON, Encabezado, Vacio } from '@/components/svi/pagina';
import { Insignia } from '@/components/svi/insignias';
import { Hoja } from '@/components/svi/hoja';
import { BarraLista, Chip, FilaTarjeta, ListaAdaptable, SelectorVista, armarUrl } from '@/components/svi/lista';
import { FotoProducto } from '@/components/tienda/foto-producto';
import { urlFotoProducto } from '@/lib/portal';
import { FormProducto } from './form-producto';

export type SP = { ok?: string; error?: string; q?: string; estado?: string; tab?: string; vista?: string; nuevo?: string; editar?: string };

const ESTADOS: [string, string][] = [['activos', 'Activos'], ['inactivos', 'Inactivos'], ['borradores', 'Borradores'], ['sin_foto', 'Sin foto'], ['sin_texto', 'Sin texto para la tienda']];

/* eslint-disable @typescript-eslint/no-explicit-any */
// Lista de productos (Tarjetas | Lista) y panel de alta/edición. Sin consultas: la página le pasa las filas.
export function VistaProductos({ ps, sp, original }: { ps: any[]; sp: SP; original?: string | null }) {
  const marcas = [...new Set(ps.map((p) => p.marca as string))];
  const base = { q: sp.q, estado: sp.estado, tab: sp.tab, vista: sp.vista };
  const url = armarUrl('/productos', base);
  const lista = sp.vista === 'lista';

  const cumple = (p: (typeof ps)[number], e?: string) =>
    e === 'activos' ? p.activo : e === 'inactivos' ? !p.activo : e === 'borradores' ? p.activo && p.en_tienda === false : e === 'sin_foto' ? !p.imagen : e === 'sin_texto' ? !p.descripcion_tienda : true;
  const q = (sp.q ?? '').trim().toLowerCase();
  const filas = ps.filter((p) => cumple(p, sp.estado) && (!sp.tab || p.marca === sp.tab)
    && (!q || [p.nombre, p.marca, p.sku, p.varietal].some((x) => String(x ?? '').toLowerCase().includes(q))));
  const editando = sp.editar ? ps.find((p) => p.id === sp.editar) : undefined;
  const foto = (p: (typeof ps)[number]) => ({ marca: p.marca, nombre: p.nombre, varietal: p.varietal, color: p.color, foto: urlFotoProducto(p.imagen) ?? null, miniatura: urlFotoProducto(p.imagen_miniatura), alt: p.imagen_alt ?? null });
  const estadoDe = (p: (typeof ps)[number]) => (p.activo ? (p.en_tienda === false ? <Insignia tono="info">Borrador</Insignia> : p.imagen ? null : <Insignia tono="alerta">Sin foto</Insignia>) : <Insignia>Inactivo</Insignia>);

  return (
    <>
      <Encabezado sobre="Configuración" titulo="Productos"
        bajada={<>Lo que le vendés a la red y muestra la tienda. Los costos se cargan en <Link href="/costos" className="link">Costos y gastos</Link>.</>}
        acciones={<Link href={url({ nuevo: '1', editar: undefined })} scroll={false} className={BOTON.primario}><Plus className="h-4 w-4" aria-hidden />Nuevo producto</Link>} />
      <Aviso sp={sp} />
      <datalist id="marcas">{marcas.map((m) => <option key={m} value={m} />)}</datalist>

      <BarraLista ruta="/productos" params={base} q={sp.q} placeholder="Buscá por nombre, marca, SKU o varietal…"
        total={`${filas.length} de ${ps.length}`}
        acciones={<SelectorVista lista={lista} hrefTarjetas={url({ vista: undefined })} hrefLista={url({ vista: 'lista' })} />}
        chips={<>
          {ESTADOS.map(([k, t]) => (
            <Chip key={k} href={url({ estado: sp.estado === k ? undefined : k })} activo={sp.estado === k}>{t} · {ps.filter((p) => cumple(p, k)).length}</Chip>
          ))}
          {marcas.length > 1 && marcas.map((m) => <Chip key={m} href={url({ tab: sp.tab === m ? undefined : m })} activo={sp.tab === m}>{m}</Chip>)}
        </>} />

      {!filas.length ? (
        <section className="card-soft p-5"><Vacio titulo={ps.length ? 'Ningún producto coincide' : 'Todavía no hay productos'} texto={ps.length ? 'Sacá un filtro o limpiá la búsqueda.' : 'Agregá el primero con «Nuevo producto».'} /></section>
      ) : lista ? (
        <ListaAdaptable
          tabla={
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-muted-foreground"><tr className="border-b border-border">
                <th className="px-4 py-2.5 font-medium">Foto</th><th className="px-4 py-2.5 font-medium">Producto</th><th className="px-4 py-2.5 font-medium">Marca</th>
                <th className="px-4 py-2.5 font-medium">SKU</th><th className="px-4 py-2.5 font-medium">Varietal</th><th className="px-4 py-2.5 text-right font-medium">Caja</th><th className="px-4 py-2.5 font-medium">Estado</th>
              </tr></thead>
              <tbody>
                {filas.map((p) => (
                  <tr key={p.id} className={`border-b border-border last:border-0 hover:bg-accent/40 ${sp.editar === p.id ? 'bg-primary/5' : ''}`}>
                    <td className="px-4 py-2"><div className="grid h-12 w-10 place-items-center"><FotoProducto p={foto(p)} className="h-12" chica /></div></td>
                    <td className="px-4 py-2"><Link href={url({ editar: p.id, nuevo: undefined })} scroll={false} className="font-medium text-foreground hover:text-primary hover:underline">{p.nombre}</Link></td>
                    <td className="px-4 py-2">{p.marca}</td>
                    <td className="px-4 py-2 font-mono text-xs">{p.sku}</td>
                    <td className="px-4 py-2">{p.varietal ?? '—'}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{p.unidades_por_caja}</td>
                    <td className="px-4 py-2">{estadoDe(p) ?? <Insignia tono="ok">Activo</Insignia>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          }
          tarjetas={filas.map((p) => (
            <li key={p.id}><FilaTarjeta href={url({ editar: p.id, nuevo: undefined })} activa={sp.editar === p.id}
              marca={<span className="grid h-12 w-10 shrink-0 place-items-center"><FotoProducto p={foto(p)} className="h-12" chica /></span>}
              titulo={p.nombre} detalle={`${p.marca} · ${p.sku}`} estado={estadoDe(p)} cifra={`${p.unidades_por_caja} x caja`} /></li>
          ))} />
      ) : (
        <ul className="grid grid-cols-1 gap-3 min-[400px]:grid-cols-2 sm:gap-4 lg:grid-cols-3 xl:grid-cols-4">
          {filas.map((p) => (
            <li key={p.id}>
              <Link href={url({ editar: p.id, nuevo: undefined })} scroll={false}
                className={`card-soft group flex h-full flex-col overflow-hidden transition hover:shadow-lift focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${p.activo ? '' : 'opacity-70'}`}>
                <div className="relative grid h-44 place-items-center bg-gradient-to-b from-muted to-card">
                  <span className="absolute left-3 top-3 z-[1] flex gap-1">{estadoDe(p)}</span>
                  <FotoProducto p={foto(p)} className="h-36" chica />
                </div>
                <div className="flex flex-1 flex-col gap-1 p-4">
                  <p className="truncate text-[11px] font-medium uppercase tracking-[0.12em] text-muted-foreground">{p.marca}</p>
                  <h2 className="font-display text-lg font-semibold leading-tight text-foreground group-hover:text-primary">{p.nombre}</h2>
                  <p className="text-xs text-muted-foreground">{p.varietal ? `${p.varietal} · ` : ''}{p.formato_ml} ml · caja de {p.unidades_por_caja} · <span className="font-mono">{p.sku}</span></p>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}

      {(sp.nuevo || editando) && (
        <Hoja ancho="xl" cerrar={url({ nuevo: undefined, editar: undefined })} sobre={editando ? 'Editar producto' : 'Configuración'}
          titulo={editando ? `${editando.marca} ${editando.nombre}` : 'Nuevo producto'}
          insignias={editando && !editando.activo ? <Insignia>Inactivo</Insignia> : undefined}
          bajada={editando ? <>SKU <span className="font-mono">{editando.sku}</span>. Editar no cambia los pedidos ya hechos.</> : 'Lo obligatorio primero. El alta no crea stock: entra por embotellado o ingreso.'}>
          <FormProducto p={editando} original={original} cerrar={url({ nuevo: undefined, editar: undefined })} />
        </Hoja>
      )}
    </>
  );
}
