'use client';

import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { esPrueba, etiquetaEntorno, textoVersion, version } from '@/lib/version';

export type Item = { href: string; label: string };
export type Grupo = { titulo?: string; items: Item[] };
/** Un espacio de trabajo (Red de distribuidores, Bodega): su menú, su título y su color. Activo según el prefijo de la ruta. */
export type Espacio = { id: string; titulo: string; corto: string; inicio: string; prefijo?: string; grupos: Grupo[] };

/**
 * Menú superior: accesos directos + secciones desplegables, y debajo una fila
 * con las opciones de la sección actual (así los submenús siempre están a la vista).
 * En pantallas chicas, un botón "Menú" muestra todo con los títulos de cada sección.
 */
export function Nav({ grupos: gruposFijos, espacios, nombre, sub, salir, inicio: inicioFijo = '/', cuenta = '/cuenta' }: { grupos?: Grupo[]; espacios?: Espacio[]; nombre: string; sub: string; salir: () => Promise<void>; inicio?: string; cuenta?: string }) {
  const path = usePathname();
  const espacio = espacios
    ? espacios.find((e) => e.prefijo && (path === e.prefijo || path.startsWith(e.prefijo + '/'))) ?? espacios.find((e) => !e.prefijo) ?? espacios[0]
    : undefined;
  const grupos = espacio?.grupos ?? gruposFijos ?? [];
  const inicio = espacio?.inicio ?? inicioFijo;
  const enBodega = espacio?.id === 'bodega';
  const [abierto, setAbierto] = useState<string | null>(null); // desplegable abierto (desktop)
  const [movil, setMovil] = useState(false);
  const barra = useRef<HTMLDivElement>(null);

  // Ruta activa: la coincidencia más larga (así /crm/etapas no marca también /crm)
  const todos = grupos.flatMap((g) => g.items);
  const activoHref = todos
    .filter((i) => (i.href === '/' ? path === '/' : path === i.href || path.startsWith(i.href + '/')))
    .sort((a, b) => b.href.length - a.href.length)[0]?.href;
  const grupoActivo = grupos.find((g) => g.titulo && g.items.some((i) => i.href === activoHref));

  // Cerrar al navegar, al hacer clic afuera o con Escape
  useEffect(() => {
    setAbierto(null);
    setMovil(false);
  }, [path]);
  useEffect(() => {
    const fuera = (e: MouseEvent) => {
      if (barra.current && !barra.current.contains(e.target as Node)) setAbierto(null);
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setAbierto(null);
    document.addEventListener('mousedown', fuera);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', fuera);
      document.removeEventListener('keydown', esc);
    };
  }, []);

  const directos = grupos.filter((g) => !g.titulo).flatMap((g) => g.items);
  const secciones = grupos.filter((g) => g.titulo);
  const claseTop = (activo: boolean) =>
    `relative flex items-center gap-1 rounded-md px-3 py-2 text-sm transition ${
      activo ? 'font-medium text-white after:absolute after:inset-x-3 after:-bottom-[9px] after:h-0.5 after:bg-[#c9a46a]' : 'text-neutral-300 hover:bg-white/5 hover:text-white'
    }`;

  return (
    <header className="sticky top-0 z-40 print:hidden">
      <div ref={barra} className={`${enBodega ? 'bg-[#3a1219]' : 'bg-tinta'} text-white shadow-sm`}>
        <div className="mx-auto flex max-w-screen-2xl items-center gap-2 px-4 py-2">
          <Link href={inicio} className="mr-3 flex shrink-0 items-center gap-2">
            <Image src="/logo-descomunal.png" alt="Descomunal" width={32} height={32} priority />
            <span className="hidden leading-tight sm:block">
              <span className="block text-[9px] font-semibold uppercase tracking-[0.25em] text-[#c9a46a]">Sistema Vitivinícola Integral</span>
              <span className="block text-sm font-semibold">{espacio?.titulo ?? 'Descomunal'}</span>
            </span>
          </Link>
          {espacios && espacios.length > 1 && (
            <div className="flex shrink-0 rounded-lg bg-white/10 p-0.5 text-xs" role="navigation" aria-label="Espacio de trabajo">
              {espacios.map((e) => (
                <Link
                  key={e.id}
                  href={e.inicio}
                  aria-current={e.id === espacio?.id ? 'true' : undefined}
                  className={`rounded-md px-2.5 py-1 font-medium transition ${e.id === espacio?.id ? 'bg-white text-tinta' : 'text-neutral-300 hover:text-white'}`}
                >
                  {e.corto}
                </Link>
              ))}
            </div>
          )}
          {esPrueba && (
            <span className="rounded bg-amber-400 px-1.5 py-0.5 text-[10px] font-bold uppercase text-tinta">
              {etiquetaEntorno}
              {version.pr && ` · PR #${version.pr}`}
            </span>
          )}

          {/* Escritorio */}
          <nav className="ml-2 hidden flex-1 items-center gap-0.5 lg:flex" aria-label="Menú principal">
            {directos.map((i) => (
              <Link key={i.href} href={i.href} className={claseTop(i.href === activoHref)} aria-current={i.href === activoHref ? 'page' : undefined}>
                {i.label}
              </Link>
            ))}
            {secciones.map((g) => {
              const t = g.titulo!;
              const activo = grupoActivo?.titulo === t;
              return (
                <div key={t} className="relative">
                  <button
                    type="button"
                    onClick={() => setAbierto(abierto === t ? null : t)}
                    aria-expanded={abierto === t}
                    aria-haspopup="true"
                    className={claseTop(activo)}
                  >
                    {t}
                    <span aria-hidden className={`text-[10px] transition ${abierto === t ? 'rotate-180' : ''}`}>▾</span>
                  </button>
                  {abierto === t && (
                    <div className="absolute left-0 top-full mt-2 min-w-56 rounded-lg border border-neutral-200 bg-white py-1.5 text-neutral-800 shadow-lg">
                      {g.items.map((i) => (
                        <Link
                          key={i.href}
                          href={i.href}
                          className={`block px-4 py-2 text-sm hover:bg-vino-claro ${i.href === activoHref ? 'font-medium text-vino' : ''}`}
                          aria-current={i.href === activoHref ? 'page' : undefined}
                        >
                          {i.label}
                        </Link>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </nav>

          {/* Usuario */}
          <div className="relative ml-auto hidden lg:block">
            <button
              type="button"
              onClick={() => setAbierto(abierto === '__usuario' ? null : '__usuario')}
              aria-expanded={abierto === '__usuario'}
              className="flex items-center gap-2 rounded-md px-3 py-2 text-sm text-neutral-300 hover:bg-white/5 hover:text-white"
            >
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white/10 text-xs font-semibold text-white">
                {nombre.trim().charAt(0).toUpperCase() || '?'}
              </span>
              <span className="hidden max-w-40 truncate xl:inline">{nombre}</span>
              <span aria-hidden className="text-[10px]">▾</span>
            </button>
            {abierto === '__usuario' && (
              <div className="absolute right-0 top-full mt-2 w-64 rounded-lg border border-neutral-200 bg-white py-2 text-sm text-neutral-800 shadow-lg">
                <div className="px-4 pb-2">
                  <div className="font-medium">{nombre}</div>
                  <div className="text-xs text-neutral-500">{sub}</div>
                </div>
                <Link href={cuenta} className="block px-4 py-2 hover:bg-vino-claro">Mi usuario</Link>
                <form action={salir}>
                  <button className="block w-full px-4 py-2 text-left hover:bg-vino-claro">Salir</button>
                </form>
                <div className="mt-1 border-t border-neutral-100 px-4 pt-2 text-[10px] leading-relaxed text-neutral-400" title={version.fecha}>{textoVersion()}</div>
              </div>
            )}
          </div>

          {/* Celular */}
          <button onClick={() => setMovil(!movil)} aria-expanded={movil} className="ml-auto rounded border border-white/20 px-3 py-1 text-sm lg:hidden">
            {movil ? 'Cerrar' : 'Menú'}
          </button>
        </div>

        {movil && (
          <nav className="max-h-[80vh] overflow-y-auto border-t border-white/10 px-4 pb-4 lg:hidden" aria-label="Menú principal">
            <div className="grid gap-0.5 py-2">
              {directos.map((i) => (
                <Link key={i.href} href={i.href} className={`rounded-md px-3 py-2 text-sm ${i.href === activoHref ? 'bg-white/10 font-medium' : 'text-neutral-300'}`}>{i.label}</Link>
              ))}
            </div>
            {secciones.map((g) => (
              <div key={g.titulo} className="border-t border-white/10 py-2">
                <div className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-[#c9a46a]">{g.titulo}</div>
                <div className="grid gap-0.5 sm:grid-cols-2">
                  {g.items.map((i) => (
                    <Link key={i.href} href={i.href} className={`rounded-md px-3 py-2 text-sm ${i.href === activoHref ? 'bg-white/10 font-medium' : 'text-neutral-300'}`}>{i.label}</Link>
                  ))}
                </div>
              </div>
            ))}
            <div className="border-t border-white/10 px-3 pt-3 text-xs text-neutral-400">
              <div className="font-medium text-white">{nombre}</div>
              <div>{sub}</div>
              <div className="mt-2 flex gap-4">
                <Link href={cuenta} className="hover:text-white">Mi usuario</Link>
                <form action={salir}><button className="hover:text-white">Salir</button></form>
              </div>
              <div className="mt-2 text-[10px]">{textoVersion()}</div>
            </div>
          </nav>
        )}
      </div>

      {/* Opciones de la sección actual */}
      {grupoActivo && (
        <div className="hidden border-b border-neutral-200 bg-white lg:block">
          <nav className="mx-auto flex max-w-screen-2xl items-center gap-1 overflow-x-auto px-4" aria-label={grupoActivo.titulo}>
            <span className="mr-2 shrink-0 text-[11px] font-semibold uppercase tracking-wider text-neutral-400">{grupoActivo.titulo}</span>
            {grupoActivo.items.map((i) => (
              <Link
                key={i.href}
                href={i.href}
                aria-current={i.href === activoHref ? 'page' : undefined}
                className={`shrink-0 border-b-2 px-3 py-2.5 text-sm transition ${
                  i.href === activoHref ? 'border-vino font-medium text-vino' : 'border-transparent text-neutral-600 hover:border-neutral-300 hover:text-neutral-900'
                }`}
              >
                {i.label}
              </Link>
            ))}
          </nav>
        </div>
      )}
    </header>
  );
}
