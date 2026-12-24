'use client';
import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { Bell, ChevronsLeft, ChevronsRight, Menu, MoreHorizontal, Plus, X } from 'lucide-react';
import { iconoDe } from './iconos';
import { esPrueba, etiquetaEntorno, textoVersion, version } from '@/lib/version';
import { InterruptorTema } from './tema';
import { Paleta, type Resultado } from './paleta';

export type Item = { href: string; label: string; corto?: string };
export type Grupo = { titulo?: string; items: Item[] };
/** Un espacio de trabajo (Red de distribuidores, Bodega): su menú y su inicio. Activo según el prefijo de la ruta. */
export type Espacio = { id: string; titulo: string; corto: string; inicio: string; prefijo?: string; prefijos?: string[]; grupos: Grupo[]; registrar: Item[]; abajo?: Item[] };


/** Cáscara 3.0. PC (≥ 1024): barra lateral con etiquetas, colapsable. Tablet (768–1023): barra lateral compacta con iconos.
 *  Celular (< 768): barra inferior (accesos del espacio + Más con todas las secciones, el cambio de espacio y el tema)
 *  y Registrar flotante. Arriba siempre: buscador (Ctrl+K), alarmas y tema. */
export function Shell({ espacios, nombre, sub, salir, buscar, alarmas, cuenta = '/cuenta', children }: {
  espacios: Espacio[]; nombre: string; sub: string; salir: () => Promise<void>; buscar: (q: string) => Promise<Resultado[]>;
  alarmas?: { cantidad: number; href: string }; cuenta?: string; children: React.ReactNode;
}) {
  const path = usePathname();
  const coincide = (e: Espacio) => [e.prefijo, ...(e.prefijos ?? [])].some((p) => p && (path === p || path.startsWith(p + '/')));
  const espacio = espacios.find(coincide) ?? espacios.find((e) => !e.prefijo && !e.prefijos?.length) ?? espacios[0];
  const [colapsada, setColapsada] = useState(false);
  const [movil, setMovil] = useState(false);
  const [registrar, setRegistrar] = useState(false);
  const caja = useRef<HTMLDivElement>(null);
  const cajaMovil = useRef<HTMLDivElement>(null);

  useEffect(() => { try { setColapsada(localStorage.getItem('svi-barra') === 'colapsada'); } catch {} }, []);
  useEffect(() => { setMovil(false); setRegistrar(false); }, [path]);
  useEffect(() => {
    const fuera = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!caja.current?.contains(t) && !cajaMovil.current?.contains(t)) setRegistrar(false);
    };
    document.addEventListener('mousedown', fuera);
    return () => document.removeEventListener('mousedown', fuera);
  }, []);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { setMovil(false); setRegistrar(false); } };
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, []);
  const colapsar = () => { const n = !colapsada; setColapsada(n); try { localStorage.setItem('svi-barra', n ? 'colapsada' : 'abierta'); } catch {} };

  const todos = espacio.grupos.flatMap((g) => g.items);
  const activoHref = todos
    .filter((i) => (i.href === '/' ? path === '/' : path === i.href || path.startsWith(i.href + '/')))
    .sort((a, b) => b.href.length - a.href.length)[0]?.href;
  const pantallas: Resultado[] = espacios.flatMap((e) => e.grupos.flatMap((g) => g.items.map((i) => ({ href: i.href, titulo: i.label, detalle: e.corto, grupo: 'Pantalla' }))));

  const barra = (compacta: boolean) => (
    <div className="flex h-full flex-col bg-[#24121A] text-[#F3EDE3]">
      <div className={`flex items-center gap-2.5 px-4 pb-4 pt-5 ${compacta ? 'justify-center px-2' : ''}`}>
        <Link href={espacio.inicio} className="flex min-w-0 items-center gap-2.5">
          <Image src="/logo-descomunal.png" alt="Descomunal" width={34} height={34} priority className="shrink-0 rounded-lg" />
          {!compacta && (
            <span className="min-w-0 leading-tight">
              <span className="block truncate font-display text-[17px] font-semibold">Sistema Vitivinícola</span>
              <span className="block text-[9px] font-semibold uppercase tracking-[0.22em] text-[#D9B86A]">Integral · {version.numero ? `v${version.numero}` : ''}</span>
            </span>
          )}
        </Link>
      </div>
      {espacios.length > 1 && !compacta && (
        <div className={`mx-3 mb-3 grid ${espacios.length > 2 ? 'grid-cols-3' : 'grid-cols-2'} rounded-lg bg-white/5 p-1 text-xs`} role="navigation" aria-label="Espacio de trabajo">
          {espacios.map((e) => (
            <Link key={e.id} href={e.inicio} aria-current={e.id === espacio.id ? 'true' : undefined}
              className={`rounded-md py-1.5 text-center font-medium transition ${e.id === espacio.id ? 'bg-[#D9B86A] text-[#24121A]' : 'text-[#B9AAA6] hover:text-white'}`}>{e.corto}</Link>
          ))}
        </div>
      )}
      {esPrueba && !compacta && (
        <span className="mx-3 mb-2 rounded bg-amber-400 px-2 py-0.5 text-center text-[10px] font-bold uppercase text-[#24121A]">{etiquetaEntorno}{version.pr && ` · PR #${version.pr}`}</span>
      )}
      <nav className="min-h-0 flex-1 overflow-y-auto px-3 pb-4 [scrollbar-width:thin]" aria-label="Menú principal">
        {espacio.grupos.map((g, gi) => (
          <div key={g.titulo ?? gi} className="mb-3">
            {g.titulo && !compacta && <div className="px-3 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#B9AAA6]/80">{g.titulo}</div>}
            {g.titulo && compacta && <div className="mx-3 my-2 border-t border-white/10" />}
            {g.items.map((i) => {
              const activo = i.href === activoHref;
              const I = iconoDe(i.label);
              return (
                <Link key={i.href} href={i.href} aria-current={activo ? 'page' : undefined} title={compacta ? i.label : undefined}
                  className={`relative flex min-h-[36px] items-center gap-2.5 rounded-lg px-3 py-[7px] text-[13.5px] transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D9B86A] ${activo ? 'bg-white/10 font-medium text-white before:absolute before:left-0 before:top-1.5 before:h-[calc(100%-12px)] before:w-[3px] before:rounded-full before:bg-[#D9B86A]' : 'text-[#D9CEC8] hover:bg-white/5 hover:text-white'} ${compacta ? 'justify-center px-0' : ''}`}>
                  <I className="h-4 w-4 shrink-0" aria-hidden />
                  {compacta ? <span className="sr-only">{i.label}</span> : <span className="truncate">{i.label}</span>}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>
      <div className="border-t border-white/10 p-3">
        {!compacta && (
          <div className="mb-2 rounded-lg bg-white/5 px-3 py-2">
            <div className="truncate text-sm font-medium">{nombre}</div>
            <div className="truncate text-xs text-[#B9AAA6]">{sub}</div>
            <div className="mt-1.5 flex gap-3 text-xs">
              <Link href={cuenta} className="text-[#D9CEC8] hover:text-white">Mi usuario</Link>
              <form action={salir}><button className="text-[#D9CEC8] hover:text-white">Salir</button></form>
            </div>
          </div>
        )}
        <button type="button" onClick={colapsar} aria-label={compacta ? 'Expandir la barra' : 'Colapsar la barra'} title={compacta ? 'Expandir' : undefined}
          className="hidden w-full items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs text-[#B9AAA6] hover:bg-white/5 hover:text-white lg:flex">
          {compacta ? <ChevronsRight className="h-4 w-4" aria-hidden /> : <><ChevronsLeft className="h-4 w-4" aria-hidden /> Colapsar</>}
        </button>
        {!compacta && <div className="mt-1 truncate px-1 text-[9px] text-[#B9AAA6]/70" title={version.fecha}>{textoVersion()}</div>}
      </div>
    </div>
  );

  const inferior = (espacio.abajo ?? []).slice(0, 3);
  const menuRegistrar = (abajo: boolean) => (
    <div role="menu" className={abajo
      ? 'fixed inset-x-3 bottom-[calc(8.5rem+env(safe-area-inset-bottom))] z-50 max-h-[60vh] overflow-y-auto rounded-2xl border border-border bg-card py-2 text-foreground shadow-lift md:hidden'
      : 'absolute right-0 top-full z-50 mt-2 w-64 rounded-xl border border-border bg-card py-1.5 text-foreground shadow-lift'}>
      <div className="px-4 pb-1 pt-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Registrar</div>
      {espacio.registrar.map((i) => {
        const I = iconoDe(i.label);
        return (
          <Link key={i.href + i.label} role="menuitem" href={i.href} className="flex min-h-[44px] items-center gap-3 px-4 py-2 text-sm hover:bg-accent focus-visible:bg-accent focus-visible:outline-none">
            <I className="h-4 w-4 text-muted-foreground" aria-hidden />{i.label}
          </Link>
        );
      })}
    </div>
  );
  return (
    <div className="min-h-screen md:flex">
      <aside className="sticky top-0 hidden h-screen w-[68px] shrink-0 print:hidden md:block lg:hidden">{barra(true)}</aside>
      <aside className={`sticky top-0 hidden h-screen shrink-0 print:hidden lg:block ${colapsada ? 'w-[68px]' : 'w-64'}`}>{barra(colapsada)}</aside>
      {movil && (
        <div className="fixed inset-0 z-50 print:hidden lg:hidden" role="dialog" aria-modal="true" aria-label="Todas las secciones">
          <div className="absolute inset-0 bg-[rgb(20_10_14/0.55)]" onClick={() => setMovil(false)} />
          <aside className="svi-panel absolute inset-y-0 left-0 w-80 max-w-[88vw]">{barra(false)}</aside>
          <button type="button" onClick={() => setMovil(false)} aria-label="Cerrar menú" className="absolute right-3 top-3 inline-flex h-11 w-11 items-center justify-center rounded-lg bg-card text-foreground"><X className="h-5 w-5" /></button>
        </div>
      )}
      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-40 flex h-14 items-center gap-2 border-b border-border bg-background/90 px-3 backdrop-blur print:hidden sm:px-6 md:h-16">
          <button type="button" onClick={() => setMovil(true)} aria-label="Abrir el menú" className="hidden h-10 w-10 items-center justify-center rounded-lg text-foreground hover:bg-accent md:inline-flex lg:hidden"><Menu className="h-5 w-5" /></button>
          <div className="min-w-0 flex-1"><Paleta pantallas={pantallas} buscar={buscar} /></div>
          {espacio.registrar.length > 0 && (
            <div ref={caja} className="relative hidden md:block">
              <button type="button" onClick={() => setRegistrar(!registrar)} aria-expanded={registrar} aria-haspopup="menu"
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-3 text-sm font-medium text-primary-foreground transition hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                <Plus className="h-4 w-4" aria-hidden />Registrar
              </button>
              {registrar && menuRegistrar(false)}
            </div>
          )}
          {alarmas && (
            <Link href={alarmas.href} aria-label={`Alarmas: ${alarmas.cantidad}`} title="Alarmas" className="relative inline-flex h-10 w-10 items-center justify-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground">
              <Bell className="h-[18px] w-[18px]" aria-hidden />
              {alarmas.cantidad > 0 && <span className="absolute -right-0.5 -top-0.5 min-w-[18px] rounded-full bg-destructive px-1 text-center text-[10px] font-semibold leading-[18px] text-white">{alarmas.cantidad > 99 ? '99+' : alarmas.cantidad}</span>}
            </Link>
          )}
          <InterruptorTema />
        </header>
        <main className="mx-auto min-w-0 max-w-[1500px] p-4 pb-[calc(9rem+env(safe-area-inset-bottom))] sm:p-6 sm:pb-[calc(9rem+env(safe-area-inset-bottom))] md:pb-6 lg:p-8">{children}</main>
      </div>

      {/* Celular: Registrar flotante y barra inferior con Más */}
      {espacio.registrar.length > 0 && (
        <div className="print:hidden md:hidden">
          {registrar && <div className="fixed inset-0 z-40 bg-[rgb(20_10_14/0.35)]" />}
          <div ref={cajaMovil}>
          {registrar && menuRegistrar(true)}
          <button type="button" onClick={() => setRegistrar(!registrar)} aria-expanded={registrar} aria-haspopup="menu" aria-label="Registrar"
            className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] right-4 z-50 inline-flex h-14 w-14 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lift transition hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring/40">
            {registrar ? <X className="h-6 w-6" aria-hidden /> : <Plus className="h-6 w-6" aria-hidden />}
          </button>
          </div>
        </div>
      )}
      <nav className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-4 border-t border-border bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur print:hidden md:hidden" aria-label="Accesos rápidos">
        {inferior.map((i) => {
          const I = iconoDe(i.label);
          const activo = i.href === '/' ? path === '/' : path === i.href || path.startsWith(i.href + '/');
          return (
            <Link key={i.href} href={i.href} aria-current={activo ? 'page' : undefined} className={`flex min-h-[56px] flex-col items-center justify-center gap-0.5 px-1 text-[11px] ${activo ? 'font-medium text-primary' : 'text-muted-foreground'}`}>
              <I className="h-5 w-5" aria-hidden /><span className="max-w-full truncate">{i.corto ?? i.label}</span>
            </Link>
          );
        })}
        {Array.from({ length: Math.max(0, 3 - inferior.length) }).map((_, k) => <span key={k} />)}
        <button type="button" onClick={() => setMovil(true)} aria-expanded={movil} className={`flex min-h-[56px] flex-col items-center justify-center gap-0.5 text-[11px] ${movil ? 'font-medium text-primary' : 'text-muted-foreground'}`}>
          <MoreHorizontal className="h-5 w-5" aria-hidden />Más
        </button>
      </nav>
    </div>
  );
}
