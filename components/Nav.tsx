'use client';

import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { esPrueba, etiquetaEntorno, textoVersion, version } from '@/lib/version';

export type Item = { href: string; label: string };
export type Grupo = { titulo?: string; items: Item[] };

const CLAVE = 'menu-grupos-abiertos';

export function Nav({ grupos, nombre, sub, salir }: { grupos: Grupo[]; nombre: string; sub: string; salir: () => Promise<void> }) {
  const path = usePathname();
  const [abierto, setAbierto] = useState(false);
  const [abiertos, setAbiertos] = useState<string[]>([]);
  // Ruta activa: la coincidencia más larga (así /crm/etapas no marca también /crm)
  const todos = grupos.flatMap((g) => g.items);
  const activoHref = todos
    .filter((i) => (i.href === '/' ? path === '/' : path === i.href || path.startsWith(i.href + '/')))
    .sort((a, b) => b.href.length - a.href.length)[0]?.href;
  const grupoActivo = grupos.find((g) => g.items.some((i) => i.href === activoHref))?.titulo;

  useEffect(() => {
    try {
      setAbiertos(JSON.parse(localStorage.getItem(CLAVE) ?? '[]'));
    } catch {
      /* sin preferencias guardadas */
    }
  }, []);
  const alternar = (t: string) =>
    setAbiertos((xs) => {
      const nuevo = xs.includes(t) ? xs.filter((x) => x !== t) : [...xs, t];
      localStorage.setItem(CLAVE, JSON.stringify(nuevo));
      return nuevo;
    });

  const enlace = (i: Item) => (
    <Link
      key={i.href}
      href={i.href}
      onClick={() => setAbierto(false)}
      className={`block rounded-md px-3 py-1.5 text-sm transition ${i.href === activoHref ? 'bg-white/10 font-medium text-white' : 'hover:bg-white/5 hover:text-white'}`}
    >
      {i.label}
    </Link>
  );

  return (
    <>
      <div className="flex items-center justify-between bg-tinta px-4 py-3 text-white lg:hidden print:hidden">
        <span className="flex items-center gap-2 text-sm font-semibold">
          <Image src="/logo-descomunal.png" alt="Descomunal" width={24} height={24} />
          Red de Distribuidores
          {esPrueba && <span className="rounded bg-amber-400 px-1.5 py-0.5 text-[10px] font-bold uppercase text-tinta">{etiquetaEntorno}</span>}
        </span>
        <button onClick={() => setAbierto(!abierto)} className="rounded border border-white/20 px-3 py-1 text-sm">
          Menú
        </button>
      </div>
      <aside
        className={`${abierto ? 'block' : 'hidden'} w-full shrink-0 bg-tinta text-neutral-300 lg:sticky lg:top-0 lg:block lg:h-screen lg:w-60 lg:overflow-y-auto print:hidden`}
      >
        <div className="hidden items-center gap-3 px-5 pb-4 pt-6 lg:flex">
          <Image src="/logo-descomunal.png" alt="Descomunal" width={40} height={40} priority />
          <div>
            <div className="text-[10px] font-semibold uppercase tracking-[0.25em] text-[#c9a46a]">Descomunal</div>
            <div className="mt-1 text-sm font-semibold text-white">Red de Distribuidores</div>
            {esPrueba && <span className="mt-1 inline-block rounded bg-amber-400 px-1.5 py-0.5 text-[10px] font-bold uppercase text-tinta">{etiquetaEntorno}{version.pr && ` · PR #${version.pr}`}</span>}
          </div>
        </div>
        <nav className="px-3 py-2">
          {grupos.map((g, gi) => {
            if (!g.titulo) return <div key={gi} className="mb-2 space-y-0.5">{g.items.map(enlace)}</div>;
            const visible = g.titulo === grupoActivo || abiertos.includes(g.titulo);
            return (
              <div key={g.titulo} className="mb-1">
                <button
                  type="button"
                  onClick={() => alternar(g.titulo!)}
                  aria-expanded={visible}
                  className="flex w-full items-center justify-between rounded-md px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-neutral-500 hover:text-neutral-300"
                >
                  {g.titulo}
                  <span className={`transition ${visible ? 'rotate-90' : ''}`} aria-hidden>›</span>
                </button>
                {visible && <div className="space-y-0.5 pb-1">{g.items.map(enlace)}</div>}
              </div>
            );
          })}
        </nav>
        <div className="mt-4 border-t border-white/10 px-5 py-4 text-xs">
          <div className="font-medium text-white">{nombre}</div>
          <div className="text-neutral-400">{sub}</div>
          <div className="mt-3 flex gap-3">
            <Link href="/cuenta" className="hover:text-white">
              Mi usuario
            </Link>
            <form action={salir}>
              <button className="hover:text-white">Salir</button>
            </form>
          </div>
          <div className="mt-4 text-[10px] leading-relaxed text-neutral-500" title={version.fecha}>{textoVersion()}</div>
        </div>
      </aside>
    </>
  );
}
