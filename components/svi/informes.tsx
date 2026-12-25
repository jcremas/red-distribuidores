import Link from 'next/link';
import { ArrowRight, Download, FileBarChart, Monitor, Printer } from 'lucide-react';
import { Encabezado, Vacio } from '@/components/svi/pagina';
import { Insignia } from '@/components/svi/insignias';
import { BarraLista, Chip, FilaTarjeta, ListaAdaptable, SelectorVista, armarUrl } from '@/components/svi/lista';
import { RUTA_INFORMES, TEXTO_DESCARGA, informesPara, type Descarga, type EspacioInforme, type Informe } from '@/lib/informes';

// Tablero de informes de un espacio: tarjetas (o lista) que abren la pantalla real del informe,
// donde se filtra y se descarga. No genera archivos ni muestra cifras propias.
type Sp = { q?: string; tab?: string; vista?: string };
const SOBRE: Record<EspacioInforme, string> = { red: 'Red de Distribuidores', bodega: 'Bodega', admin: 'Administración' };
const ICONO: Record<Descarga, typeof Download> = { csv: Download, imprimir: Printer, pantalla: Monitor };

function Formatos({ i }: { i: Informe }) {
  return (
    <span className="flex flex-wrap gap-1.5">
      {i.descarga.map((d) => {
        const I = ICONO[d];
        return <span key={d} className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground"><I className="h-3 w-3" aria-hidden />{TEXTO_DESCARGA[d]}</span>;
      })}
    </span>
  );
}

export function CatalogoInformes({ espacio, sp, verPlata }: { espacio: EspacioInforme; sp: Sp; verPlata: boolean }) {
  const ruta = RUTA_INFORMES[espacio];
  const todos = informesPara(espacio, { verPlata });
  const texto = (sp.q ?? '').trim().toLowerCase();
  const buscados = todos.filter((i) => !texto || [i.titulo, i.texto, i.grupo].some((x) => x.toLowerCase().includes(texto)));
  const grupos = [...new Set(todos.map((i) => i.grupo))];
  const grupo = sp.tab && grupos.includes(sp.tab) ? sp.tab : undefined;
  const filas = buscados.filter((i) => !grupo || i.grupo === grupo);
  const listos = filas.filter((i) => i.ruta);
  const propuestos = filas.filter((i) => !i.ruta);
  const base = { q: sp.q, tab: sp.tab, vista: sp.vista };
  const url = armarUrl(ruta, base);
  const lista = sp.vista === 'lista';

  return (
    <div className="font-svi">
      <Encabezado sobre={SOBRE[espacio]} titulo="Informes"
        bajada="Cada informe abre su pantalla, donde elegís período y filtros y lo descargás. Ver un informe no cambia ningún dato." />
      <BarraLista ruta={ruta} params={base} q={sp.q} placeholder="Buscá un informe…"
        total={<>{listos.length} {listos.length === 1 ? 'informe' : 'informes'}</>}
        acciones={<SelectorVista lista={lista} hrefTarjetas={url({ vista: undefined })} hrefLista={url({ vista: 'lista' })} />}
        chips={grupos.map((g) => (
          <Chip key={g} href={url({ tab: grupo === g ? undefined : g })} activo={grupo === g}>
            {g} <span className="tabular-nums opacity-70">{buscados.filter((i) => i.grupo === g && i.ruta).length}</span>
          </Chip>
        ))} />

      {!listos.length ? <section className="card-soft p-5"><Vacio titulo="No hay informes con estos criterios" texto="Probá con otra búsqueda o tocá Limpiar." /></section> : lista ? (
        <ListaAdaptable
          tabla={
            <table className="w-full text-sm">
              <thead><tr className="border-b border-border text-left text-[11px] uppercase tracking-[0.1em] text-muted-foreground">
                <th className="px-4 py-3 font-medium">Informe</th><th className="px-4 py-3 font-medium">Tema</th><th className="px-4 py-3 font-medium">Formato</th><th className="px-4 py-3" />
              </tr></thead>
              <tbody className="divide-y divide-border">
                {listos.map((i) => (
                  <tr key={i.id} className="transition hover:bg-accent/40">
                    <td className="px-4 py-2.5"><Link href={i.ruta!} className="font-semibold text-primary hover:underline">{i.titulo}</Link><span className="block text-xs text-muted-foreground">{i.texto}</span></td>
                    <td className="px-4 py-2.5 text-muted-foreground">{i.grupo}</td>
                    <td className="px-4 py-2.5"><Formatos i={i} /></td>
                    <td className="px-4 py-2.5 text-right"><Link href={i.ruta!} className="inline-flex min-h-[36px] items-center gap-1 text-sm font-medium text-primary hover:underline">Abrir<ArrowRight className="h-3.5 w-3.5" aria-hidden /></Link></td>
                  </tr>
                ))}
              </tbody>
            </table>
          }
          tarjetas={listos.map((i) => (
            <li key={i.id}><FilaTarjeta href={i.ruta!} titulo={i.titulo} detalle={`${i.grupo} · ${i.descarga.map((d) => TEXTO_DESCARGA[d]).join(' · ')}`} /></li>
          ))} />
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {listos.map((i) => (
            <li key={i.id} className="card-soft flex flex-col gap-3 p-5">
              <span className="flex items-center gap-2">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary"><FileBarChart className="h-4 w-4" aria-hidden /></span>
                <span className="text-[11px] font-medium uppercase tracking-[0.1em] text-muted-foreground">{i.grupo}</span>
              </span>
              <span>
                <span className="block font-semibold text-foreground">{i.titulo}</span>
                <span className="mt-1 block text-sm text-muted-foreground">{i.texto}</span>
              </span>
              <span className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-1">
                <Formatos i={i} />
                <Link href={i.ruta!} className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground transition hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:min-h-[36px]">
                  Abrir informe<ArrowRight className="h-4 w-4" aria-hidden />
                </Link>
              </span>
            </li>
          ))}
        </ul>
      )}

      {propuestos.length > 0 && (
        <section className="mt-8">
          <h2 className="mb-3 text-sm font-semibold text-foreground">Por hacer</h2>
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {propuestos.map((i) => (
              <li key={i.id} className="rounded-xl border border-dashed border-border p-4">
                <span className="flex items-start justify-between gap-2">
                  <span className="font-medium text-foreground">{i.titulo}</span>
                  <Insignia>Propuesto</Insignia>
                </span>
                <span className="mt-1 block text-sm text-muted-foreground">{i.texto}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
